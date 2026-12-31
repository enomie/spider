// What the scripts that build body variants share.
import { fileURLToPath } from 'node:url';

export const BODIES_DIR = fileURLToPath(new URL('../src/shared/skeleton/bodies', import.meta.url));

/** the edges with a triangle on one side only, as pairs of point indices: the rims of holes and open seams */
export function findOpenEdges(triangles) {
  const halfEdges = new Set(triangles.flatMap(([a, b, c]) => [`${a},${b}`, `${b},${c}`, `${c},${a}`]));
  return [...halfEdges].map((edge) => edge.split(',').map(Number)).filter(([a, b]) => !halfEdges.has(`${b},${a}`));
}
