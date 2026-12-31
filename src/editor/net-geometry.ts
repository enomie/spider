import type { BodyNet } from '../shared/skeleton/body-net-types';
/** Corner positions of both halves of a body net: per stored triangle its face and then the mirrored one. */

export function netPositions({ points, triangles }: BodyNet): Float32Array {
  return new Float32Array(
    triangles.flatMap(([a, b, c]) => [
      ...[a, b, c].flatMap((i) => [...points[i]!.p]),
      ...[a, c, b].flatMap((i) => {
        const [x, y, z] = points[i]!.p;
        return [-x, y, z];
      }),
    ]),
  );
}
