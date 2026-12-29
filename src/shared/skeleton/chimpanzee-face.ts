/** The forms of a chimpanzee's face its bones do not give: brow, eye sockets, muzzle and round ears. */
import type { BodyForm } from '../../core/skeleton/body-net';
import type { Segment, SegmentPose } from '../../core/skeleton/skeleton';

/** where the left eye and ear are in the pose the net is made in; all forms are placed from them */
export function findHead(segments: readonly Segment[], poses: readonly SegmentPose[]) {
  const of = (name: string) => poses[segments.findIndex((s) => s.definition.name === name && s.sign === 1)]!;
  return { eye: of('eye').start, ear: of('ear') };
}

export function shapeChimpanzeeFace(segments: readonly Segment[], poses: readonly SegmentPose[]): BodyForm[] {
  const { eye: { x, y, z }, ear } = findHead(segments, poses);
  const tip = ear.end;
  return [
    // the heavy brow
    { from: [0, y + 0.022, z + 0.006], to: [x + 0.018, y + 0.019, z - 0.004], radius: [0.015, 0.012] },
    // the rounded muzzle and the chin below it
    { from: [0, y - 0.042, z - 0.012], to: [0, y - 0.05, z + 0.012], radius: [0.038, 0.03] },
    { from: [0, y - 0.075, z - 0.02], to: [0.012, y - 0.075, z - 0.006], radius: [0.022, 0.018] },
    { from: [x, y, z + 0.012], to: [x, y, z + 0.03], radius: [0.018, 0.018], isHollow: true },
    // a large ear with a hollow
    { from: [tip.x, tip.y, tip.z], to: [tip.x, tip.y + 0.004, tip.z], radius: [0.032, 0.03] },
    { from: [tip.x, tip.y, tip.z + 0.042], to: [tip.x, tip.y, tip.z + 0.05], radius: [0.023, 0.023], isHollow: true },
  ];
}
