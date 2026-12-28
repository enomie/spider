/** Corner positions of both halves of a body net: per stored triangle its face and then the mirrored one. */
import type { BodyNet } from '../core/skeleton/body-net';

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
