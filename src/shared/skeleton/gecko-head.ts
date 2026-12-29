/** What a gecko's head has beyond its bones: broad jaws, a flat crown and the line of the mouth. */
import type { BodyForm } from '../../core/skeleton/body-net';
import type { Segment, SegmentPose } from '../../core/skeleton/skeleton';

/** the skull in the pose the net is made in; all forms are placed from it */
export function findSkull(segments: readonly Segment[], poses: readonly SegmentPose[]): SegmentPose {
  return poses[segments.findIndex((s) => s.definition.name === 'skull')]!;
}

export function shapeGeckoHead(segments: readonly Segment[], poses: readonly SegmentPose[]): BodyForm[] {
  const { start, end } = findSkull(segments, poses);
  const crown = start.y + 0.115;
  return [
    // the jaw muscles make the head a broad wedge
    { from: [0.125, start.y - 0.025, start.z + 0.11], to: [0.06, end.y - 0.02, end.z - 0.04], radius: [0.12, 0.068] },
    { from: [0, end.y - 0.015, end.z - 0.1], to: [0.045, end.y - 0.015, end.z - 0.005], radius: [0.085, 0.065] },
    // cut flat from above
    { from: [0, crown + 0.3, start.z + 0.14], to: [0, crown + 0.3, end.z + 0.05], radius: [0.3, 0.3], isHollow: true },
  ];
}
