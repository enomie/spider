/**
 * Drawing a weapon from its slot, stowing it, and taking one up from the ground: the way of the hand and of what is in
 * it. Each part ends when hand and weapon have arrived; there is no timeline. See `docs/SLOTS.md`.
 */
import { Quaternion, Vector3 } from 'three';
import type { Holdable } from '../../shared/holdable';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';
import type { HandFrame } from './carry';
import { gripFrame, type HeldPlace } from './grip-pose';
import { createSlots } from './slots';
import { BEND_RATE, DOWN, SQUAT_RATE, centerOfMass, createStoop } from './stoop';

/** how fast hand and weapon go, meters and radians per second */
const HAND_RATE = 1.8;
const TURN_RATE = 8;
/** how fast what is in the hand shifts and turns in it, meters and radians per second */
const SHIFT_RATE = 1.2;
const SWIVEL_RATE = 7;
/** the side of the elbow on the way to and from the back, out to the right and a little down and back; radians a second it changes */
const BACK_ELBOW = new Vector3(-1, -0.3, -0.3).normalize();
const THIGH_ELBOW = new Vector3(-1, -0.6, -0.5).normalize();
/** this close to its slot a weapon being put away turns the way it will hang, meters */
const NEARING = 0.35;
/** where the way to the back leads, out beside the right shoulder: x left, y up, z ahead from it, meters */
const OVER_SHOULDER = new Vector3(-0.35, 0.05, -0.05);

export type DrawPhase = 'idle' | 'reach' | 'bring' | 'out' | 'stow' | 'release' | 'stoop';

interface Frame {
  wrist: Vector3;
  turn: Quaternion;
}

export function createDraw(segments: readonly Segment[]) {
  const slots = createSlots(segments);
  const stoop = createStoop(segments);
  const shoulder = segments.findIndex((segment) => segment.id === 'upperArmRight');
  const pelvis = segments.findIndex((segment) => segment.id === 'pelvis');

  let phase: DrawPhase = 'idle';
  let item: Holdable | null = null;
  /** in body space from the hips: the right hand, and with a weapon in it the turn of the weapon; and the left hand */
  let right: Frame | null = null;
  let left: Frame | null = null;
  let isPast = false;
  /** what lies on the ground and is being taken up */
  let lying: HeldPlace | null = null;
  let bend = 0;
  let squat = 0;
  /** how the weapon lies against where the hand as it is drawn would have it: the wrist does not turn every way */
  const offset = { shift: new Vector3(), turn: new Quaternion() };
  /** where it lay before it was taken, until the hand has it */
  let from: HeldPlace | null = null;
  let isSettled = true;
  /** the side of the right elbow on the way, in body space */
  const elbow = THIGH_ELBOW.clone();
  /** how the way has the weapon turned, in the world */
  const way = new Quaternion();

  const travel = (from: Frame, to: Frame, seconds: number): boolean => {
    const way = to.wrist.clone().sub(from.wrist);
    const most = HAND_RATE * seconds;
    if (way.length() <= most) from.wrist.copy(to.wrist);
    else from.wrist.add(way.setLength(most));
    from.turn.rotateTowards(to.turn, TURN_RATE * seconds);
    return from.wrist.equals(to.wrist) && from.turn.angleTo(to.turn) < 1e-3;
  };
  const go = (next: DrawPhase): void => {
    phase = next;
    isPast = false;
  };
  const reset = (): void => {
    go('idle');
    item = right = left = lying = from = null;
    bend = squat = 0;
  };

  return {
    reset,
    /** takes up `next`, lying at `place` in the world; only with nothing in the hands */
    take: (next: Holdable, place: HeldPlace): void => {
      if (phase !== 'idle') return;
      item = next;
      lying = { position: place.position.clone(), turn: place.turn.clone() };
      go('stoop');
    },
    get phase() {
      return phase;
    },
    /** the weapon the hands are busy with */
    get item() {
      return item;
    },
    /** whether the weapon is in the hand, on its way or out */
    get isInHand() {
      return phase === 'bring' || phase === 'out' || phase === 'stow';
    },
    /**
     * Where the weapon in hand is drawn, `inHand` being where the hand as drawn would have it. On the way it is turned
     * as the way has it, not as far as the wrist gets; taken and put away it shifts between hand and slot.
     */
    place(posed: readonly SegmentPose[], inHand: HeldPlace, seconds: number): HeldPlace {
      const grip = new Vector3(...item!.grips.main.wrist);
      const hand = grip.clone().applyQuaternion(inHand.turn).add(inHand.position);
      const turn = phase === 'out' ? inHand.turn : way.clone();
      const position = hand.sub(grip.applyQuaternion(turn));
      if (from) {
        offset.shift.copy(from.position).sub(position);
        from = null;
      }
      const goal = new Vector3();
      if (phase === 'stow') {
        const slot = slots(item!.slot, item!, posed).position;
        if (slot.distanceTo(position) < NEARING) goal.copy(slot).sub(position);
      }
      if (phase === 'out') offset.turn.rotateTowards(new Quaternion(), SWIVEL_RATE * seconds);
      else offset.turn.identity();
      const left = goal.sub(offset.shift);
      isSettled = left.length() <= SHIFT_RATE * seconds;
      offset.shift.add(left.clampLength(0, SHIFT_RATE * seconds));
      const result = { ...inHand, position: position.add(offset.shift), turn: offset.turn.clone().multiply(turn) };
      // what the hand is short of the way's turn, once it is out, is turned over from here
      if (phase !== 'out') offset.turn.copy(turn).multiply(inHand.turn.clone().invert());
      return result;
    },
    /** the side of the right elbow on the way, in body space */
    get elbow() {
      return elbow;
    },
    /** meters the hips are to sink */
    get squat() {
      return squat;
    },
    /**
     * `seconds` on toward `wanted`. `loose` are where the hands hang with nothing, `held` is where the weapon in hand is
     * to be, `drawn` the body as it was last drawn, which the slots are on. Bends the back of `posed` to what is on the
     * ground. The frames of the hands that are on the way, if any.
     */
    apply(posed: SegmentPose[], yaw: Quaternion, wanted: Holdable | null, loose: () => { right: HandFrame; left: HandFrame },
      held: HeldPlace | null, drawn: readonly SegmentPose[] | null, seconds: number): { right: HandFrame | null; left: HandFrame | null } | null {
      if (shoulder < 0) return null;
      if (phase === 'stoop' || bend > 0) {
        const upright = new Vector3();
        centerOfMass(segments, posed, upright);
        const down = phase === 'stoop';
        bend = down ? Math.min(DOWN.bend, bend + BEND_RATE * seconds) : Math.max(0, bend - BEND_RATE * seconds);
        squat = down ? Math.min(DOWN.squat, squat + SQUAT_RATE * seconds) : Math.max(0, squat - SQUAT_RATE * seconds);
        stoop.bend(posed, yaw, bend);
        stoop.balance(posed, yaw, upright);
      }
      const back = yaw.clone().invert();
      const hips = posed[pelvis]!.start;
      const local = ({ wrist, turn }: Frame): Frame => ({ wrist: wrist.clone().sub(hips).applyQuaternion(back), turn: back.clone().multiply(turn) });
      const world = ({ wrist, turn }: Frame): Frame => ({ wrist: wrist.clone().applyQuaternion(yaw).add(hips), turn: yaw.clone().multiply(turn) });

      if (phase === 'idle') {
        if (!wanted) return null;
        item = wanted;
        right = local(loose().right);
        go('reach');
      }
      // taken up from the ground, the hand sets out from where it hangs
      right ??= local(loose().right);
      const weapon = item!;
      const { main, support } = weapon.grips;
      /** the weapon lying at `place`, as its main wrist and its turn */
      const gripped = ({ position, turn }: HeldPlace): Frame => local({ wrist: gripFrame(main, position, turn).wrist, turn });
      /** the hand on the weapon so gripped */
      const handOn = (frame: Frame): Frame => {
        const { wrist, turn } = world(frame);
        return local(gripFrame(main, wrist.clone().sub(new Vector3(...main.wrist).applyQuaternion(turn)), turn));
      };
      const slot = (): HeldPlace => slots(weapon.slot, weapon, drawn ?? posed);
      const over = weapon.slot === 'thigh' ? null : local({ wrist: posed[shoulder]!.start.clone().add(OVER_SHOULDER.clone().applyQuaternion(yaw)), turn: yaw }).wrist;
      elbow.copy(weapon.slot === 'thigh' ? THIGH_ELBOW : BACK_ELBOW);
      /** on to `goal`, over the shoulder on the way to or from the back */
      const along = (from: Frame, goal: Frame): boolean => {
        if (over && !isPast) {
          isPast = travel(from, { wrist: over, turn: goal.turn }, seconds);
          return false;
        }
        return travel(from, goal, seconds);
      };

      // another is wanted: back the way it came
      if (phase === 'reach' && wanted !== weapon) go('release');
      if ((phase === 'bring' || phase === 'out') && wanted !== weapon) {
        if (phase === 'out' && held) right = gripped(held);
        go('stow');
      } else if (phase === 'stow' && wanted === weapon && !lying) go('bring');

      if (phase === 'reach') {
        const { position, turn } = slot();
        if (along(right!, local(gripFrame(main, position, turn)))) {
          right = gripped({ position, turn });
          from = { position, turn };
          go('bring');
        }
      } else if (phase === 'stoop') {
        const { position, turn } = lying!;
        const there = local(gripFrame(main, position, turn));
        if (travel(right!, there, seconds) && bend === DOWN.bend) {
          right = gripped(lying!);
          from = lying;
          go('stow');
        }
      } else if (phase === 'bring' && held) {
        if (along(right!, gripped(held))) go('out');
      } else if (phase === 'stow') {
        if (along(right!, gripped(slot())) && isSettled) {
          lying = null;
          right = handOn(right!);
          go('release');
        }
      } else if (phase === 'release') {
        const done = along(right!, local(loose().right));
        if (done && bend === 0) {
          reset();
          return null;
        }
      }

      if (phase === 'out') return null;
      way.copy(yaw).multiply(right!.turn);
      const carrying = phase === 'bring' || phase === 'stow';
      const hand = carrying ? handOn(right!) : right!;
      // the other hand comes to its grip as the weapon comes forward, and leaves it as it goes
      const isOnWeapon = support && phase === 'bring';
      if (support && (isOnWeapon || left)) {
        left ??= local(loose().left);
        const place = world(right!);
        const grip = isOnWeapon
          ? local(gripFrame(support, place.wrist.clone().sub(new Vector3(...main.wrist).applyQuaternion(place.turn)), place.turn))
          : local(loose().left);
        if (travel(left, grip, seconds) && !isOnWeapon) left = null;
      }
      return { right: world(hand), left: left && world(left) };
    },
  };
}
