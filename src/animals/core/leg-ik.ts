/**
 * Finds the joint angles that bring one leg's toe joint to a point. The leg lies in a plane: two segments reach for the
 * wrist or hock, the segment below keeps the direction it is given, the ball joint on top tilts the plane sideways.
 */
import { Quaternion, Vector3 } from 'three';
import type { JointAngles, Segment, SegmentPose } from './skeleton';

const DEGREES = 180 / Math.PI;
const LATERAL = new Vector3(1, 0, 0);

export interface LegChain {
  /** segment ids from the mount down: blade (front legs only), upper, lower, meta, toes */
  blade?: number;
  upper: number;
  lower: number;
  meta: number;
  toes: number;
  /** which way the middle joint points: elbows back, knees ahead */
  bend: 1 | -1;
}

export interface LegGoal {
  /** toe joint, world */
  target: Vector3;
  /** turn of the shoulder blade, degrees, and its shift, meters */
  blade: number;
  slide: number;
  /** turn of metacarpus or metatarsus and of the toes against their rest direction, degrees, positive backwards */
  meta: number;
  toes: number;
}

/** angle from up toward forward of a direction in the rest pose, degrees in 0..360 */
const restAngle = (direction: number) => (((90 - direction) % 360) + 360) % 360;

export function findLegChain(segments: readonly Segment[], side: 'Left' | 'Right', isFront: boolean): LegChain {
  const find = (name: string): number => {
    const index = segments.findIndex((s) => s.id === `${name}${side}`);
    if (index < 0) throw new Error(`no segment ${name}${side}`);
    return index;
  };
  return isFront
    ? { blade: find('shoulderBlade'), upper: find('upperArm'), lower: find('forearm'), meta: find('metacarpus'), toes: find('frontToes'), bend: 1 }
    : { upper: find('thigh'), lower: find('shank'), meta: find('metatarsus'), toes: find('hindToes'), bend: -1 };
}

/**
 * Adds the angles of one leg to `angles`, by segment id. `poses` is the skeleton with that leg unposed: it places the
 * mount and tells how the trunk is turned.
 */
export function solveLegAngles(
  segments: readonly Segment[],
  poses: readonly SegmentPose[],
  chain: LegChain,
  goal: LegGoal,
  angles: Record<string, NonNullable<JointAngles[string]>>,
): void {
  const at = (index: number) => segments[index]!;
  const lengthOf = (index: number) => at(index).definition.length;
  const restOf = (index: number) => restAngle(at(index).definition.direction);
  const top = chain.blade ?? chain.upper;
  const parent = at(top).parent;
  // the frame the leg's angles are counted in: the trunk as posed, without the rest direction of the segment
  const frame = poses[parent]!.orientation
    .clone()
    .multiply(new Quaternion().setFromAxisAngle(LATERAL, restOf(parent) / DEGREES).invert());

  const mount = poses[top]!.start.clone();
  let bladeTurn = 0;
  if (chain.blade !== undefined) {
    const range = at(chain.blade).definition.joint!;
    bladeTurn = Math.min(range.bend[1], Math.max(range.bend[0], goal.blade));
    const slide = Math.min(range.slide![1], Math.max(range.slide![0], goal.slide));
    const along = new Vector3(0, 1, 0).applyAxisAngle(LATERAL, (restOf(chain.blade) + bladeTurn) / DEGREES).applyQuaternion(frame);
    mount.addScaledVector(along, lengthOf(chain.blade) + slide);
    // where the upper segment hangs off the blade, sideways
    mount.add(poses[chain.upper]!.start.clone().sub(poses[chain.blade]!.end).projectOnVector(new Vector3(1, 0, 0).applyQuaternion(frame)));
    angles[at(chain.blade).id] = { bend: bladeTurn, slide };
  }

  const metaAngle = restOf(chain.meta) + goal.meta;
  const toTarget = goal.target.clone().sub(mount).applyQuaternion(frame.clone().invert());
  const [first, second] = [lengthOf(chain.upper), lengthOf(chain.lower)];
  let upperAngle = 180;
  let lowerAngle = 180;
  let tilt = 0;
  // the tilt of the plane and the angles in it depend on each other: a few rounds settle both
  for (let round = 0; round < 4; round++) {
    // the joint above the toes, from the direction the segment in between is to have
    const metaRadians = metaAngle / DEGREES;
    const joint = toTarget.clone().sub(
      new Vector3(-Math.sin(tilt), Math.cos(tilt) * Math.cos(metaRadians), Math.cos(tilt) * Math.sin(metaRadians))
        .multiplyScalar(lengthOf(chain.meta)),
    );
    const depth = -Math.hypot(joint.x, joint.y) * Math.sign(-joint.y || 1);
    const distance = Math.min(first + second - 1e-3, Math.max(Math.abs(first - second) + 1e-3, Math.hypot(depth, joint.z)));
    const toward = (Math.atan2(joint.z, depth) * DEGREES + 360) % 360;
    const open = Math.acos((first ** 2 + distance ** 2 - second ** 2) / (2 * first * distance)) * DEGREES;
    upperAngle = toward + chain.bend * open;
    const reachY = distance * Math.cos(toward / DEGREES) - first * Math.cos(upperAngle / DEGREES);
    const reachZ = distance * Math.sin(toward / DEGREES) - first * Math.sin(upperAngle / DEGREES);
    lowerAngle = (Math.atan2(reachZ, reachY) * DEGREES + 360) % 360;
    const a = upperAngle / DEGREES;
    tilt = Math.atan2(-toTarget.x, Math.cos(a) * toTarget.y + Math.sin(a) * toTarget.z);
  }

  // every joint turns by what its segment turns more than the one above
  const turns = [upperAngle - restOf(chain.upper), lowerAngle - restOf(chain.lower), goal.meta, goal.toes];
  angles[at(chain.upper).id] = { bend: turns[0]! - bladeTurn, side: tilt * DEGREES * at(chain.upper).sign };
  angles[at(chain.lower).id] = { bend: turns[1]! - turns[0]! };
  angles[at(chain.meta).id] = { bend: turns[2]! - turns[1]! };
  angles[at(chain.toes).id] = { bend: turns[3]! - turns[2]! };
}
