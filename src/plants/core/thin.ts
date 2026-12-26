import type { GrownPlant } from './move';

/** A lighter version for the middle distance: without twigs, with one leaf of `leafStride` grown to cover for them. */
export function thinPlant({ nodes, leaves }: GrownPlant, minRadius: number, leafStride: number): GrownPlant {
  // wood only gets thinner outward, so what is left stays connected; the stem always stays
  const indexOf = new Map<number, number>();
  const kept = nodes.flatMap((node, index) => {
    if (node.order > 0 && node.radius < minRadius) return [];
    const parent = node.parent < 0 ? -1 : indexOf.get(node.parent);
    if (parent === undefined) return [];
    indexOf.set(index, indexOf.size);
    return [{ ...node, parent }];
  });
  const grow = Math.sqrt(leafStride);
  return {
    nodes: kept,
    leaves: leaves.filter((_, index) => index % leafStride === 0).map((leaf) => ({ ...leaf, size: leaf.size * grow })),
  };
}
