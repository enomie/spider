/**
 * IK for any limb of any ragdoll: the joint angles that bring the end of a chain of segments to a point, within the
 * joint ranges, by the IK core in `ik.ts`.
 */
import { MathUtils, Vector3 } from 'three';
import { solveChain, toTurn } from './ik';
import { measureTurn, type RagdollPose, type RagdollSegment } from './ragdoll';

const ROUNDS = 3;
/** most one axis turns in a round, radians */
const STEP = 0.6;
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] as const;

/** a chain, root first, laid by its joint angles; segments without any keep how they lie, within their ranges */
function createLay(segments: readonly RagdollSegment[], poses: readonly RagdollPose[], chain: readonly number[], given?: ReadonlyMap<number, readonly number[]>) {
  const root = poses[segments[chain[0]!]!.parent]!;
  const links = chain.map((index, i) => {
    const segment = segments[index]!;
    const parent = poses[segment.parent]!;
    const back = parent.orientation.clone().invert();
    const { bend, twist, side, isHinge } = segment.joint;
    const ranges = isHinge ? [bend, [0, 0] as const, [0, 0] as const] : [bend, twist, side];
    const angles = given?.get(index)
      ?? measureTurn(parent.orientation.clone().multiply(segment.frame).invert().multiply(poses[index]!.orientation));
    return {
      index, segment, ranges,
      /** where it hangs on the segment before, as that one sees it */
      offset: i === 0 ? poses[index]!.start.clone() : poses[index]!.start.clone().sub(parent.start).applyQuaternion(back),
      angles: angles.map((angle, k) => MathUtils.clamp(angle, ...ranges[k]!)),
    };
  });
  const place = () => {
    let above = root.orientation;
    let at = links[0]!.offset.clone();
    return links.map(({ segment, offset, angles }, i) => {
      if (i > 0) at = offset.clone().applyQuaternion(above).add(at);
      const frame = above.clone().multiply(segment.frame);
      const orientation = frame.clone().multiply(toTurn(angles));
      above = orientation;
      return { start: at.clone(), frame, orientation, end: new Vector3(0, segment.length, 0).applyQuaternion(orientation).add(at) };
    });
  };
  return { links, place };
}

/** where the segments of `chain` come to be with their joints at `angles` */
export const turnedPoses = (
  segments: readonly RagdollSegment[], poses: readonly RagdollPose[], chain: readonly number[], angles: ReadonlyMap<number, readonly number[]>,
): RagdollPose[] => createLay(segments, poses, chain, angles).place();

/** angles by segment that bring the end of `chain`, root first, to `target`; start from how it lies */
export function reach(
  segments: readonly RagdollSegment[],
  poses: readonly RagdollPose[],
  chain: readonly number[],
  target: Vector3,
): Map<number, number[]> {
  const { links, place } = createLay(segments, poses, chain);
  const angles = links.flatMap((link) => link.angles);
  let placed = place();
  solveChain({
    angles,
    ranges: links.flatMap((link) => link.ranges),
    // the joint at the end first; bend, twist and side of each
    order: links.flatMap((_, j) => [0, 1, 2].map((k) => (links.length - 1 - j) * 3 + k)),
    place() {
      links.forEach((link, j) => (link.angles = angles.slice(j * 3, j * 3 + 3)));
      placed = place();
      return placed.at(-1)!.end;
    },
    hinge(i) {
      const k = i % 3;
      const { start, frame, orientation } = placed[(i - k) / 3]!;
      return { pivot: start, axis: AXES[k]!.clone().applyQuaternion(k === 1 ? orientation : frame), perRadian: 1 };
    },
  }, target, { rounds: ROUNDS, step: STEP });
  return new Map(links.map(({ index }, j) => [index, angles.slice(j * 3, j * 3 + 3)]));
}
