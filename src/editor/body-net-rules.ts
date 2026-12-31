/** A body net as a net for the mesh tools: a mirrored half, seam points locked, new points mix bone weights. */
import type { MeshNetRules } from '../mesh-edit/mesh-net';
import type { BodyNetPoint, BoneWeights } from '../shared/skeleton/body-net-types';
import type { Segment } from '../shared/skeleton/segment-types';

/** skinned meshes take at most four bones per point */
const MAX_BONES = 4;

export function createBodyNetRules(segments: readonly Segment[]): MeshNetRules<BodyNetPoint> {
  /** a point on the middle line is stored with the left segment of a pair */
  const toLeft = (index: number): number => segments.findIndex((s) => s.definition === segments[index]!.definition);
  const mix = (sources: readonly (readonly [BodyNetPoint, number])[], onCentre: boolean): BoneWeights => {
    const weights = new Map<number, number>();
    for (const [point, share] of sources) {
      for (const [index, weight] of point.w) {
        const stored = onCentre ? toLeft(index) : index;
        weights.set(stored, (weights.get(stored) ?? 0) + weight * share);
      }
    }
    const strongest = [...weights].sort((a, b) => b[1] - a[1]).slice(0, MAX_BONES);
    const total = strongest.reduce((sum, [, weight]) => sum + weight, 0);
    return strongest.map(([index, weight]) => [index, weight / total] as const);
  };
  return {
    mirrored: true,
    positionOf: (point) => point.p,
    isLocked: (point) => point.isLocked === true,
    movedPoint: (point, p) => ({ ...point, p }),
    mixedPoint: (p, sources, onCentre) => ({ p, w: mix(sources, onCentre) }),
  };
}
