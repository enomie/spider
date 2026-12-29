/** Where one lying as a ragdoll stands up again. */
import { Vector3 } from 'three';
import type { Segment, SegmentPose } from './skeleton';

/** what a rise needs to know of the segments */
export const toRiseSegments = (segments: readonly Segment[]) =>
  segments.map(({ parent, definition: { length, thickness } }) => ({ parent, length, thickness }));

export interface Stand {
  position: Vector3;
  heading: number;
}

/** the middle of its trunk, facing as its trunk lies; backwards for `facing` -1 */
export function findStand(segments: readonly Segment[], lying: readonly SegmentPose[], facing: 1 | -1 = 1): Stand {
  const [hips, shoulders] = [lying[segments.findIndex((s) => s.id === 'pelvis')]!.start, lying[segments.findIndex((s) => s.id === 'chest')]!.end];
  return {
    position: hips.clone().add(shoulders).multiplyScalar(0.5),
    heading: Math.atan2(facing * (shoulders.x - hips.x), facing * (shoulders.z - hips.z)),
  };
}
