/**
 * How an arm gets from one source to another: its hand target travels from where the arm was drawn to where the new
 * source has it, no faster than a hand moves. Nothing of two poses is mixed. Once there, it follows the source.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { lay } from './limbs';
import { createLimbSolver } from './living-limbs';
import { bendToPole } from '../ik';
import type { Paw } from './rig';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** how fast a hand travels to its new source against its shoulder, in lengths of its arm per second */
const TRAVEL_SPEED = 1.5;
/** fastest it moves with that, the floor pushing it up on the way included */
export const HAND_SPEED = 3;
/** fastest a bone of the arm or hand turns about on the way, radians per second */
const TURN_SPEED = 5;
/** closer than this to the source, in arm lengths and radians, it has arrived */
const ARRIVED = 1e-3;
/** an elbow closer to the line from shoulder to wrist than this, in upper arm lengths: the arm is straight */
const STRAIGHT = 0.1;

/** an arm as seen from the chest */
interface Held {
  /** which side of the line from shoulder to wrist the elbow is on, unit length; of a straight arm the last one seen */
  side: Vector3;
  wrist: Vector3;
  /** of each bone from the shoulder blade to the digits */
  turns: Quaternion[];
}

interface Arm {
  held: Held;
  isTravelling: boolean;
  /** came by a led way and has not arrived since */
  isLed: boolean;
}

export function createArmTravel(segments: readonly Segment[], anatomy: readonly Segment[], below: (root: number) => readonly number[],
  /** how far the hand of an arm would reach under the floor */
  sunk: (posed: readonly SegmentPose[], paw: Paw) => number) {
  const solve = createLimbSolver(anatomy);
  const chest = segments.findIndex((s) => s.id === 'chest');
  const arms = new Map<Paw['name'], Arm>();
  const bonesOf = ({ blade, upper, lower, meta }: Paw['chain']): number[] => [...(blade === undefined ? [] : [blade]), upper, lower, meta, ...below(meta)];

  const seen = (posed: readonly SegmentPose[], { chain }: Paw, last?: Vector3): Held => {
    const back = posed[chest]!.orientation.clone().invert();
    const shoulder = posed[chain.upper]!.start;
    const from = (point: Vector3) => point.clone().sub(shoulder).applyQuaternion(back);
    const wrist = from(posed[chain.meta]!.start);
    const side = from(posed[chain.upper]!.end).projectOnPlane(wrist.clone().normalize());
    // nearly straight, the elbow is on no side that could be told
    const isStraight = side.length() < STRAIGHT * segments[chain.upper]!.definition.length;
    return {
      side: isStraight && last ? last.clone() : side.normalize(),
      wrist,
      turns: bonesOf(chain).map((i) => back.clone().multiply(posed[i]!.orientation)),
    };
  };

  /**
   * Lays the arm as `held` says, its bones placed against each other as `posed` has them, the wrist `lift` higher than
   * held.
   */
  const place = (posed: SegmentPose[], paw: Paw, held: Held, frame: Quaternion, lift = 0, isLed = false): void => {
    const { blade, upper, lower, meta } = paw.chain;
    const was = [...posed];
    const bones = bonesOf(paw.chain);
    const turnOf = (i: number) => frame.clone().multiply(held.turns[bones.indexOf(i)]!);
    const put = (i: number, start: Vector3) => {
      const orientation = turnOf(i);
      // along the bone as it lies in itself, which for a digit closed on something is not its own length axis
      const along = was[i]!.end.clone().sub(was[i]!.start).applyQuaternion(was[i]!.orientation.clone().invert());
      posed[i] = { start, orientation, end: along.applyQuaternion(orientation).add(start) };
    };
    if (blade !== undefined) put(blade, was[blade]!.start);
    const shoulder = blade === undefined ? was[upper]!.start : posed[blade]!.end;
    const wrist = held.wrist.clone().applyQuaternion(frame).add(shoulder);
    wrist.y += lift;
    const side = held.side.clone().applyQuaternion(frame);
    // on a led way the elbow is where it has swivelled to: the solver would put it over at once where a joint binds
    const [elbow, reached] = isLed
      ? bendToPole(shoulder, wrist, side, segments[upper]!.definition.length, segments[lower]!.definition.length, 0)
      : solve(posed, upper, lower, shoulder, wrist, side, true);
    posed[upper] = lay({ ...was[upper]!, orientation: turnOf(upper) }, shoulder, elbow);
    posed[lower] = lay({ ...was[lower]!, orientation: turnOf(lower) }, elbow, reached);
    put(meta, reached);
    for (const i of below(meta)) {
      const { parent } = segments[i]!;
      const offset = was[i]!.start.clone().sub(was[parent]!.start).applyQuaternion(was[parent]!.orientation.clone().invert());
      put(i, offset.applyQuaternion(posed[parent]!.orientation).add(posed[parent]!.start));
    }
  };

  /**
   * Takes the arm of `paw`, as its source laid it in `posed`, `seconds` on. `isChanged`: it has that source anew, and
   * sets out from where it is. `isLed`: its source is itself a way, so the hand keeps with it, only elbow and bones
   * taking their time. Whether it is still on the way.
   */
  return (posed: SegmentPose[], paw: Paw, isChanged: boolean, seconds: number, isLed = false): boolean => {
    const own = arms.get(paw.name);
    const aim = seen(posed, paw, own?.held.side);
    if (!own) {
      arms.set(paw.name, { held: aim, isTravelling: false, isLed: false });
      return false;
    }
    own.isTravelling ||= isChanged || isLed;
    own.isLed ||= isLed;
    if (!own.isTravelling) {
      own.held = aim;
      return false;
    }
    const { held } = own;
    const length = segments[paw.chain.upper]!.definition.length + segments[paw.chain.lower]!.definition.length;
    const most = isLed ? HAND_SPEED * seconds : TRAVEL_SPEED * length * seconds;
    const way = aim.wrist.clone().sub(held.wrist);
    held.wrist.add(way.multiplyScalar(MathUtils.clamp(most / (way.length() || 1), 0, 1)));
    // the elbow swivels over, it does not cross the arm
    // kept square to the arm as it goes, or it would come out on the other side as the arm swings past it
    if (own.isLed) held.side.projectOnPlane(held.wrist.clone().normalize()).normalize();
    const swivel = new Quaternion().setFromUnitVectors(held.side, aim.side);
    held.side.applyQuaternion(new Quaternion().rotateTowards(swivel, TURN_SPEED * seconds));
    held.turns.forEach((turn, i) => turn.rotateTowards(aim.turns[i]!, TURN_SPEED * seconds));
    const isThere = held.wrist.distanceTo(aim.wrist) < ARRIVED * length && held.turns.every((turn, i) => turn.angleTo(aim.turns[i]!) < ARRIVED);
    if (isThere) own.isTravelling = own.isLed = false;
    else {
      const laid = [...posed];
      place(posed, paw, held, posed[chest]!.orientation, 0, own.isLed);
      // the floor holds what travels too: the elbow gives way
      const lift = sunk(posed, paw);
      if (lift > 0) {
        posed.splice(0, posed.length, ...laid);
        place(posed, paw, held, posed[chest]!.orientation, lift, own.isLed);
      }
    }
    return !isThere;
  };
}
