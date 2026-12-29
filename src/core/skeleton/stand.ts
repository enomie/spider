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

/** the middle of its trunk, the head staying where it lies */
export function findStand(segments: readonly Segment[], lying: readonly SegmentPose[]): Stand {
  const [hips, shoulders] = [lying[segments.findIndex((s) => s.id === 'pelvis')]!.start, lying[segments.findIndex((s) => s.id === 'chest')]!.end];
  return {
    position: hips.clone().add(shoulders).multiplyScalar(0.5),
    heading: Math.atan2(shoulders.x - hips.x, shoulders.z - hips.z),
  };
}
