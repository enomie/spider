/**
 * How an arm gets from one source to another: its hand target travels from where the arm was drawn to where the new
 * source has it, no faster than a hand moves. Nothing of two poses is mixed. Once there, it follows the source.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { lay } from './limbs';
import { createLimbSolver } from './living-limbs';
import type { Paw } from './rig';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** fastest a hand travels against its shoulder, in lengths of its arm per second */
export const HAND_SPEED = 3;
/** fastest a bone of the arm or hand turns about on the way, radians per second */
const TURN_SPEED = 5;
/** closer than this to the source, in arm lengths and radians, it has arrived */
const ARRIVED = 1e-3;

/** an arm as seen from the chest */
interface Held {
  /** which side of the line from shoulder to wrist the elbow is on, unit length; of a straight arm the last one seen */
  side: Vector3;
  wrist: Vector3;
  /** of each bone from the shoulder blade to the digits */
  turns: Quaternion[];
}

const Y = new Vector3(0, 1, 0);

export function createArmTravel(segments: readonly Segment[], anatomy: readonly Segment[], below: (root: number) => readonly number[]) {
  const solve = createLimbSolver(anatomy);
  const chest = segments.findIndex((s) => s.id === 'chest');
  const arms = new Map<Paw['name'], { held: Held; isTravelling: boolean }>();
  const bonesOf = ({ blade, upper, lower, meta }: Paw['chain']): number[] => [...(blade === undefined ? [] : [blade]), upper, lower, meta, ...below(meta)];

  const seen = (posed: readonly SegmentPose[], { chain }: Paw): Held => {
    const back = posed[chest]!.orientation.clone().invert();
    const shoulder = posed[chain.upper]!.start;
    const from = (point: Vector3) => point.clone().sub(shoulder).applyQuaternion(back);
    return {
      side: from(posed[chain.upper]!.end).projectOnPlane(from(posed[chain.meta]!.start).normalize()).normalize(),
      wrist: from(posed[chain.meta]!.start),
      turns: bonesOf(chain).map((i) => back.clone().multiply(posed[i]!.orientation)),
    };
  };

  /** lays the arm as `held` says, its bones placed against each other as `posed` has them */
  const place = (posed: SegmentPose[], paw: Paw, held: Held, frame: Quaternion): void => {
    const { blade, upper, lower, meta } = paw.chain;
    const was = [...posed];
    const bones = bonesOf(paw.chain);
    const turnOf = (i: number) => frame.clone().multiply(held.turns[bones.indexOf(i)]!);
    const put = (i: number, start: Vector3) => {
      const orientation = turnOf(i);
      posed[i] = { start, orientation, end: Y.clone().multiplyScalar(segments[i]!.definition.length).applyQuaternion(orientation).add(start) };
    };
    if (blade !== undefined) put(blade, was[blade]!.start);
    const shoulder = blade === undefined ? was[upper]!.start : posed[blade]!.end;
    const wrist = held.wrist.clone().applyQuaternion(frame).add(shoulder);
    const [elbow, reached] = solve(posed, upper, lower, shoulder, wrist, held.side.clone().applyQuaternion(frame), true);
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
   * sets out from where it is. Whether it is still on the way.
   */
  return (posed: SegmentPose[], paw: Paw, isChanged: boolean, seconds: number): boolean => {
    const aim = seen(posed, paw);
    const own = arms.get(paw.name);
    if (!own) {
      arms.set(paw.name, { held: aim, isTravelling: false });
      return false;
    }
    own.isTravelling ||= isChanged;
    if (!own.isTravelling) {
      own.held = aim;
      return false;
    }
    const { held } = own;
    const length = segments[paw.chain.upper]!.definition.length + segments[paw.chain.lower]!.definition.length;
    const most = HAND_SPEED * length * seconds;
    const way = aim.wrist.clone().sub(held.wrist);
    held.wrist.add(way.multiplyScalar(MathUtils.clamp(most / (way.length() || 1), 0, 1)));
    // the elbow swivels over, it does not cross the arm
    const swivel = new Quaternion().setFromUnitVectors(held.side, aim.side);
    held.side.applyQuaternion(new Quaternion().rotateTowards(swivel, TURN_SPEED * seconds));
    held.turns.forEach((turn, i) => turn.rotateTowards(aim.turns[i]!, TURN_SPEED * seconds));
    const isThere = held.wrist.distanceTo(aim.wrist) < ARRIVED * length && held.turns.every((turn, i) => turn.angleTo(aim.turns[i]!) < ARRIVED);
    if (isThere) own.isTravelling = false;
    else place(posed, paw, held, posed[chest]!.orientation);
    return !isThere;
  };
}
