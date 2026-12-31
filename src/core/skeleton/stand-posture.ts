/**
 * How one carries itself reared up, from the angles its motion names: trunk, head, arms and hands turn at their joints
 * to point so, as far as it has risen. What the legs do is not decided here.
 */
import { Quaternion, Vector3 } from 'three';
import type { SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import { buildSkeleton, computePose } from './skeleton';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

const TRUNK = /^(pelvis|lowerBack|chest)$/;
/** what a posture calls a finger's bone, from its root to its tip */
const FINGER: readonly (readonly [RegExp, string])[] = [
  [/^(frontMiddle\d|thumbMiddle)/, 'fingersMiddle'],
  [/^(frontTips\d|thumbTip)/, 'fingerTips'],
  [/^(frontDigit\d|thumb)/, 'fingers'],
];

export function createStandPosture(segments: readonly Segment[], definition: SkeletonDefinition, posture?: Readonly<Record<string, number>>,
  /** how steep its trunk stands reared up: head and arms are measured against that where the posture names no trunk */
  rearsTo = 0) {
  const directionOf = (name: string): number | undefined => posture?.[FINGER.find(([pattern]) => pattern.test(name))?.[1] ?? name];
  const shape = posture && buildSkeleton({
    ...definition,
    segments: definition.segments.map((segment) => {
      const direction = directionOf(segment.name) ?? (TRUNK.test(segment.name) ? rearsTo : undefined);
      return direction === undefined ? segment : { ...segment, direction };
    }),
  });
  /** each joint of a pose, against the bone it hangs on */
  const jointsOf = (of: readonly Segment[]): Quaternion[] => {
    const poses = computePose(of, {}, new Vector3());
    return of.map(({ parent }, i) =>
      (parent < 0 ? poses[i]!.orientation.clone() : poses[parent]!.orientation.clone().invert().multiply(poses[i]!.orientation)));
  };
  const joints = shape ? jointsOf(shape) : null;
  /** what takes a joint from its rest shape into that one */
  const changes = joints && jointsOf(segments).map((rest, i) => rest.invert().multiply(joints[i]!));
  const none = new Quaternion();
  // about which each finger bone closes into the palm, which faces back before the hand is rolled; a thumb stands across
  // the fingers and would be wrung about that axis, so it stays as it lies
  const standing = shape ? computePose(shape, {}, new Vector3()) : null;
  const curls = segments.map(({ definition }, i) => (standing && /^front/.test(definition.name) && FINGER.some(([pattern]) => pattern.test(definition.name))
    ? new Vector3(1, 0, 0).applyQuaternion(standing[i]!.orientation.clone().invert())
    : null));

  return {
    /**
     * Turns the joints of the bones `isMeant` picks `share` of the way into the standing shape (each its own where that
     * is a function), the rest going along;
     * `heading` is the way the body faces, level, and `turned` adds to a joint about the body's side axis, radians. With
     * `isKept` what the joint is doing, breathing or looking, stays on top; without, it takes the shape as it is. `curl`
     * closes each finger bone on the one before it, radians;
     * `spread` swings a bone out to the left, radians.
     */
    apply(poses: SegmentPose[], share: number | ((i: number) => number), heading: Quaternion, isMeant: (i: number) => boolean, turned: (i: number) => number = () => 0, isKept = false, curl = 0, spread: (i: number) => number = () => 0): void {
      if (!joints || (typeof share === 'number' && share <= 0)) return;
      const shareOf = typeof share === 'number' ? () => share : share;
      const before = poses.map(({ start, orientation }) => ({ start: start.clone(), orientation: orientation.clone() }));
      const side = new Vector3(1, 0, 0).applyQuaternion(heading);
      segments.forEach(({ parent, definition, sign }, i) => {
        const share = shareOf(i);
        const above = parent < 0 ? null : before[parent]!;
        const inverse = above ? above.orientation.clone().invert() : heading.clone().invert();
        const joint = inverse.multiply(before[i]!.orientation);
        // where the root points is the body's own matter, unless the posture names it
        // a bone what it is doing stays on top of takes only the change the posture names
        if (isMeant(i) && (directionOf(definition.name) !== undefined || (!isKept && above))) {
          if (isKept && above) joint.multiply(none.clone().slerp(changes![i]!, share));
          else joint.slerp(joints[i]!, share);
          // the hand turns about the length of the arm, the fingers going along
          const roll = definition.name === 'forearm' ? posture!.handRoll * sign * share * (Math.PI / 180) : 0;
          if (roll) joint.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), roll));
        }
        if (curl && curls[i] && isMeant(i)) joint.multiply(new Quaternion().setFromAxisAngle(curls[i], curl * share));
        const orientation = (above ? poses[parent]!.orientation : heading).clone().multiply(joint);
        const swing = turned(i) * share;
        if (swing) orientation.premultiply(new Quaternion().setFromAxisAngle(side, swing));
        const out = spread(i) * share;
        if (out) orientation.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1).applyQuaternion(heading), out));
        const start = above
          ? before[i]!.start.clone().sub(above.start).applyQuaternion(above.orientation.clone().invert())
              .applyQuaternion(poses[parent]!.orientation).add(poses[parent]!.start)
          : before[i]!.start;
        const end = new Vector3(0, definition.length, 0).applyQuaternion(orientation).add(start);
        poses[i] = { start, orientation, end };
      });
    },
  };
}
