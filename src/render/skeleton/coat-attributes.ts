/** What fur and marking need of a body net, corner by corner of its triangles as they are drawn. */
import { Vector3 } from 'three';
import type { AnimalCoat } from '../../shared/skeleton/animal-coats';
import type { BodyNet } from '../../shared/skeleton/body-net-types';
import type { Segment } from '../../shared/skeleton/segment-types';

/** values of the `stripe` attribute */
export const STRIPE = { none: 0, band: 1, ring: 2 } as const;

export function buildCoatAttributes({ points, triangles }: BodyNet, segments: readonly Segment[], coat: AnimalCoat) {
  // per point: normals averaged, so the shells stay closed, and the shortest hair, so bare skin stays bare
  const normals = points.map(() => new Vector3());
  const lengths = points.map(() => Infinity);
  const stripe: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  for (const [i, j, k, color] of triangles) {
    const { definition } = segments[points[i]!.w[0]![0]]!;
    // not normalized: larger triangles count more
    a.fromArray(points[j]!.p).sub(b.fromArray(points[i]!.p));
    const normal = a.cross(b.fromArray(points[k]!.p).sub(new Vector3(...points[i]!.p)));
    const length = coat.hairLength(color, definition);
    for (const corner of [i, j, k]) {
      normals[corner]!.add(normal);
      lengths[corner] = Math.min(lengths[corner]!, length);
    }
    const kind = STRIPE[coat.stripeKind?.(color, definition) ?? 'none'];
    stripe.push(kind, kind, kind);
  }
  const corners = triangles.flatMap(([i, j, k]) => [i, j, k]);
  return {
    normal: corners.flatMap((i) => normals[i]!.clone().normalize().toArray()),
    hairLength: corners.map((i) => lengths[i]!),
    stripe,
  };
}
