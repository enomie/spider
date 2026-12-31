/** The body volume of a skeleton animal or the humanoid: one part or more for every segment, head and tail included. */
import { createSegmentVolume } from '../body-volume';
import { toRagdollSegments } from './skeleton-ragdoll';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

export function createSkeletonVolume(segments: readonly Segment[]) {
  const volume = createSegmentVolume(toRagdollSegments(segments), (i) => ({
    name: segments[i]!.id,
    kind: segments[i]!.definition.part === 'leg' ? 'leg' : 'trunk',
    index: -1,
    segment: i,
  }));
  return {
    parts: volume.parts,
    update(poses: readonly SegmentPose[]): void {
      poses.forEach((pose, i) => volume.place(i, pose));
    },
  };
}
