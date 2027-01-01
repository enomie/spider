/**
 * Drawing a weapon from its slot, stowing it, and taking one up from the ground: the way of the hand and of what is in
 * it. Each part ends when hand and weapon have arrived; there is no timeline. See `docs/SLOTS.md`.
 */
import { Quaternion, Vector3 } from 'three';
import type { GripFrame, Holdable, SlotName } from '../../shared/holdable';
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
/** the side of the right elbow on the way, out to the right and down */
const ELBOW = new Vector3(-0.7, -0.7, -0.2).normalize();
/** this close to its slot a weapon being put away turns the way it will hang, meters */
const NEARING = 0.35;
/** how fast a back mount moves its weapon, meters and radians per second */
const MOUNT_RATE = 1.3;
const MOUNT_TURN = 7;

export type DrawPhase = 'idle' | 'reach' | 'bring' | 'out' | 'stow' | 'release' | 'stoop';

/** something that is only taken hold of on the ground: no slot, and what it does in the hand is its own matter */
export interface Handle {
  grips: { main: GripFrame; support?: undefined };
}

interface Frame {
  wrist: Vector3;
  turn: Quaternion;
}

export function createDraw(segments: readonly Segment[]) {
  const slots = createSlots(segments);
  const stoop = createStoop(segments);
  const pelvis = segments.findIndex((segment) => segment.id === 'pelvis');

  /** weapons kept elsewhere than their data says */
  const kept = new Map<Holdable, SlotName>();
  const slotOf = (weapon: Holdable): SlotName => kept.get(weapon) ?? weapon.slot;
  let phase: DrawPhase = 'idle';
  let item: Holdable | Handle | null = null;
  /** in body space from the hips: the right hand, and with a weapon in it the turn of the weapon; and the left hand */
  let right: Frame | null = null;
  let left: Frame | null = null;
  /** what lies on the ground and is being taken up */
  let lying: HeldPlace | null = null;
  let bend = 0;
  let squat = 0;
  /** how the weapon lies against where the hand as it is drawn would have it: the wrist does not turn every way */
  const offset = { shift: new Vector3(), turn: new Quaternion() };
  /** where it lay before it was taken, until the hand has it */
  let from: HeldPlace | null = null;
  let isSettled = true;
  /** what a back mount holds, in body space from the hips, and the point of its way it is heading for */
  let mount: { frame: Frame; step: number } | null = null;
  /** that weapon in the world, while the mount has it */
  let mounted: HeldPlace | null = null;
  /** how the body is turned */
  const facing = new Quaternion();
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
  };
  const reset = (): void => {
    go('idle');
    mount = mounted = null;
    item = right = left = lying = from = null;
    bend = squat = 0;
  };

  return {
    reset,
    /** `weapon` is kept in `slot` from now on */
    keep: (weapon: Holdable, slot: SlotName): void => void kept.set(weapon, slot),
    /** takes up `next`, lying at `place` in the world; only with nothing in the hands */
    take: (next: Holdable | Handle, place: HeldPlace): void => {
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
      const taken = item as Holdable;
      const grip = new Vector3(...taken.grips.main.wrist);
      const hand = grip.clone().applyQuaternion(inHand.turn).add(inHand.position);
      const turn = phase === 'out' ? inHand.turn : way.clone();
      const position = hand.sub(grip.applyQuaternion(turn));
      if (from) {
        offset.shift.copy(from.position).sub(position);
        from = null;
      }
      const goal = new Vector3();
      if (phase === 'stow') {
        const rail = slots.way(slotOf(taken), taken, posed, facing);
        const slot = rail.at(-1) ?? slots(slotOf(taken), taken, posed);
        if (slot.position.distanceTo(position) < NEARING) goal.copy(slot.position).sub(position);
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
    elbow: ELBOW,
    /** where the back mount has the weapon, while it does */
    get mounted() {
      return mounted;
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
      if (pelvis < 0) return null;
      if (phase === 'stoop' || bend > 0) {
        const upright = new Vector3();
        centerOfMass(segments, posed, upright);
        const down = phase === 'stoop';
        bend = down ? Math.min(DOWN.bend, bend + BEND_RATE * seconds) : Math.max(0, bend - BEND_RATE * seconds);
        squat = down ? Math.min(DOWN.squat, squat + SQUAT_RATE * seconds) : Math.max(0, squat - SQUAT_RATE * seconds);
        stoop.bend(posed, yaw, bend);
        stoop.balance(posed, yaw, upright);
      }
      facing.copy(yaw);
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
      /** the way of the back mount, none on the thigh */
      const rail = 'slot' in weapon ? slots.way(slotOf(weapon), weapon, drawn ?? posed, yaw) : [];
      /** where the hand takes it and puts it: the thigh slot, or what the mount holds out */
      const rest = (): HeldPlace => rail.at(-1) ?? slots(slotOf(weapon as Holdable), weapon as Holdable, drawn ?? posed);
      /** the mount moves on toward the shoulder or back to the slot; true once there */
      const moveMount = (out: boolean): boolean => {
        const last = rail.length - 1;
        const goalOf = (step: number): Frame => {
          const { position, turn } = rail[step]!;
          return local({ wrist: position, turn });
        };
        mount ??= { frame: goalOf(out ? 0 : last), step: out ? 1 : last - 1 };
        const goal = goalOf(mount.step);
        const way = goal.wrist.clone().sub(mount.frame.wrist);
        const most = MOUNT_RATE * seconds;
        mount.frame.wrist.add(way.clampLength(0, most));
        mount.frame.turn.rotateTowards(goal.turn, MOUNT_TURN * seconds);
        const { wrist, turn } = world(mount.frame);
        mounted = { position: wrist, turn };
        if (mount.frame.wrist.distanceTo(goal.wrist) > 1e-3 || mount.frame.turn.angleTo(goal.turn) > 1e-2) return false;
        const next = mount.step + (out ? 1 : -1);
        if (next < 0 || next > last) return true;
        mount.step = next;
        return false;
      };
      const along = (from: Frame, goal: Frame): boolean => travel(from, goal, seconds);

      // another is wanted: back the way it came
      if (phase === 'reach' && wanted !== weapon) go('release');
      if ((phase === 'bring' || phase === 'out') && wanted !== weapon) {
        if (phase === 'out' && held) right = gripped(held);
        go('stow');
      } else if (phase === 'stow' && wanted === weapon && !lying) go('bring');

      if (phase === 'reach') {
        const isOffered = rail.length === 0 || moveMount(true);
        const { position, turn } = rest();
        // the hand comes up as the weapon does, and takes it once both are there
        if (along(right!, local(gripFrame(main, position, turn))) && isOffered) {
          right = gripped({ position, turn });
          from = { position, turn };
          mount = mounted = null;
          go('bring');
        }
      } else if (phase === 'stoop') {
        const { position, turn } = lying!;
        const there = local(gripFrame(main, position, turn));
        if (travel(right!, there, seconds) && bend === DOWN.bend) {
          if ('slot' in weapon) {
            right = gripped(lying!);
            from = lying;
            go('stow');
          } else go('release');
        }
      } else if (phase === 'bring' && held) {
        if (along(right!, gripped(held))) go('out');
      } else if (phase === 'stow') {
        if (along(right!, gripped(rest())) && isSettled) {
          lying = null;
          if (rail.length) {
            mount = null;
            const { position, turn } = rest();
            mounted = { position, turn };
          }
          right = handOn(right!);
          go('release');
        }
      } else if (phase === 'release') {
        const done = along(right!, local(loose().right));
        // the mount takes it back down
        const isAway = rail.length === 0 || (mounted !== null && moveMount(false));
        if (done && isAway && bend === 0) {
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
