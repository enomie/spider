/** Where one lying as a ragdoll stands up again. */
import { Vector3 } from 'three';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

interface Stand {
  position: Vector3;
  heading: number;
}

/** the middle of its trunk, facing as its chest is turned from the way it stood */
export function findStand(segments: readonly Segment[], standing: readonly SegmentPose[], heading: number, lying: readonly SegmentPose[]): Stand {
  const chest = segments.findIndex((s) => s.id === 'chest');
  const [hips, shoulders] = [lying[segments.findIndex((s) => s.id === 'pelvis')]!.start, lying[chest]!.end];
  const turn = lying[chest]!.orientation.clone().multiply(standing[chest]!.orientation.clone().invert());
  // lying on the belly the way it faces points down, and the way its head points tells
  const ahead = new Vector3(Math.sin(heading), 1, Math.cos(heading)).applyQuaternion(turn);
  return {
    position: hips.clone().add(shoulders).multiplyScalar(0.5),
    heading: Math.atan2(ahead.x, ahead.z),
  };
}
