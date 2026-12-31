/** Carries a body net over to a skeleton of other proportions, along its bones. */
import { Vector3 } from 'three';
import type { BodyNet } from '../../shared/skeleton/body-net-types';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

export interface BindSkeleton {
  segments: readonly Segment[];
  poses: readonly SegmentPose[];
}

/** nearest a point beside the middle line may come to it */
const BESIDE = 0.001;

const girth = ({ definition }: Segment) => definition.thickness[0] + definition.thickness[1];

/** none if the other skeleton lacks a segment the net is bound to, as with another number of neck segments */
export function fitBodyNet(net: BodyNet, from: BindSkeleton, to: BindSkeleton): BodyNet | undefined {
  const partner = from.segments.map(({ id }) => to.segments.findIndex((s) => s.id === id));
  if (net.points.some(({ w }) => w.some(([i]) => partner[i]! < 0))) return undefined;
  const local = new Vector3();
  const points = net.points.map(({ p, w, ...rest }) => {
    const sum = new Vector3();
    for (const [i, weight] of w) {
      const j = partner[i]!;
      const [before, after] = [from.segments[i]!, to.segments[j]!];
      const across = girth(after) / girth(before);
      local.set(...p).sub(from.poses[i]!.start).applyQuaternion(from.poses[i]!.orientation.clone().invert());
      local.x *= across;
      local.y *= after.definition.length / before.definition.length;
      local.z *= across;
      sum.addScaledVector(local.applyQuaternion(to.poses[j]!.orientation).add(to.poses[j]!.start), weight);
    }
    // a point on the middle line stays there, one beside it does not cross it
    const x = p[0] === 0 ? 0 : Math.max(sum.x, BESIDE);
    return { ...rest, p: [x, sum.y, sum.z] as const, w: w.map(([i, weight]) => [partner[i]!, weight] as const) };
  });
  return { points, triangles: net.triangles };
}
