/** Where a worn pack sits: on the chest bone, moving with it. */
import { Matrix4, Vector3 } from 'three';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

export function createBackFrame(segments: readonly Segment[]) {
  const [chest, right, left] = ['chest', 'upperArmRight', 'upperArmLeft'].map((id) => segments.findIndex((segment) => segment.id === id)) as [number, number, number];
  /** takes pack space (`backpack.ts`) to where the figure is */
  return (poses: readonly SegmentPose[], out = new Matrix4()): Matrix4 => {
    const across = new Vector3().subVectors(poses[left]!.start, poses[right]!.start).normalize();
    const { start, end } = poses[chest]!;
    const up = new Vector3().subVectors(end, start).normalize();
    across.addScaledVector(up, -across.dot(up)).normalize();
    return out.makeBasis(across, up, new Vector3().crossVectors(across, up)).setPosition(new Vector3().addVectors(start, end).multiplyScalar(0.5));
  };
}
