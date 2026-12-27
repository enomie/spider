import type { GrownPlant } from './move';

/** one blossom or fruit of so many stays */
const ORGAN_STRIDE = 3;

/** A lighter version for the middle distance: without twigs, with one leaf of `leafStride` grown to cover for them. */
export function thinPlant({ nodes, leaves, organs = [] }: GrownPlant, minRadius: number, leafStride: number): GrownPlant {
  // wood only gets thinner outward, so what is left stays connected; the stem always stays
  const indexOf = new Map<number, number>();
  /** the node that stands for each one: itself, or for dropped wood the one it grew from */
  const standIn: number[] = [];
  const kept = nodes.flatMap((node, index) => {
    const parent = node.parent < 0 ? -1 : indexOf.get(node.parent);
    if (parent === undefined || (node.order > 0 && node.radius < minRadius)) {
      standIn[index] = standIn[node.parent]!;
      return [];
    }
    standIn[index] = indexOf.size;
    indexOf.set(index, indexOf.size);
    return [{ ...node, parent }];
  });
  const grow = Math.sqrt(leafStride);
  const organGrow = Math.sqrt(ORGAN_STRIDE);
  return {
    nodes: kept,
    leaves: leaves.filter((_, index) => index % leafStride === 0).map((leaf) => ({ ...leaf, node: standIn[leaf.node]!, size: leaf.size * grow })),
    organs: organs.filter((_, index) => index % ORGAN_STRIDE === 0).map((organ) => ({ ...organ, node: standIn[organ.node]!, size: organ.size * organGrow })),
  };
}
