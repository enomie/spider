/** Solves the living legs and arms of a skeleton, two bones each, with the IK core and their joint ranges. */
import type { Vector3 } from 'three';
import { solveLimb, type ArmBones, type Bone } from '../ik';
import { toRagdollSegments } from './skeleton-ragdoll';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** the two bones starting at segment `upper`, as the IK core takes them */
export function toBones(segments: readonly Segment[]): (upper: number, lower: number) => [Bone, Bone] {
  const all = toRagdollSegments(segments, 'living');
  const bone = (i: number): Bone => {
    const { frame, length, joint: { isHinge, bend, twist, side } } = all[i]!;
    // a hinge turns sideways only as far as the living limb adds it
    return { frame, length, ranges: isHinge ? [bend, [0, 0], side] : [bend, twist, side] };
  };
  return (upper, lower) => [bone(upper), bone(lower)];
}

/** the bones of an arm, shoulder blade to hand, as the IK core takes them */
export function toArmBones(segments: readonly Segment[]): (blade: number, upper: number, lower: number, hand: number) => ArmBones {
  const pair = toBones(segments);
  return (blade, upper, lower, hand) => {
    const [first, last] = pair(blade, hand);
    return [first, ...pair(upper, lower), last];
  };
}

/**
 * A solver for the limbs of one skeleton: the elbow or knee and the end of the lower bone of the limb whose bones are
 * segments `upper` and `lower`, hanging as `poses` has it, from `root` toward `target`, bent toward `pole`.
 */
export function createLimbSolver(segments: readonly Segment[]) {
  const bonesOf = toBones(segments);
  const known = new Map<number, [Bone, Bone]>();
  return (poses: readonly SegmentPose[], upper: number, lower: number, root: Vector3, target: Vector3, pole: Vector3, isExact = false) => {
    let bones = known.get(upper);
    if (!bones) known.set(upper, (bones = bonesOf(upper, lower)));
    return solveLimb(poses[segments[upper]!.parent]!.orientation, ...bones, root, target, pole, isExact);
  };
}
