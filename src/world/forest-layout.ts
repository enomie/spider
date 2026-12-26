import { createRandom, type PresetName } from '../plants/core';

/** edge of a forest tile, meters */
export const TILE_SIZE = 24;
/** grown individuals per kind; the forest repeats them, turned differently */
export const VARIANTS = 2;
/** the obstacle course and the start stay clear */
const CLEARING = { minX: -36, maxX: 36, minZ: -16, maxZ: 34 };

/** how large each kind grows in the spider world, and how many of it a tile holds */
export const KINDS: Record<PresetName, { scale: number; perTile: number }> = {
  broadleaf: { scale: 3, perTile: 1 },
  spruce: { scale: 3, perTile: 0.5 },
  willow: { scale: 3, perTile: 0.25 },
  sapling: { scale: 2, perTile: 1 },
  shrub: { scale: 1.6, perTile: 2 },
  bamboo: { scale: 1.6, perTile: 0.5 },
  herb: { scale: 1.2, perTile: 3 },
};

export interface Placement {
  kind: PresetName;
  variant: number;
  /** absolute world position, independent of the floating origin */
  x: number;
  z: number;
  turn: number;
}

/** what grows on a tile; the same tile always holds the same plants */
export function placementsOf(tileX: number, tileZ: number): Placement[] {
  const random = createRandom(Math.imul(tileX, 73856093) ^ Math.imul(tileZ, 19349663));
  const placements: Placement[] = [];
  for (const [kind, { perTile }] of Object.entries(KINDS) as [PresetName, (typeof KINDS)[PresetName]][]) {
    // the fraction of a plant is the chance of one more
    const count = Math.floor(perTile + random());
    for (let index = 0; index < count; index++) {
      const x = (tileX + random()) * TILE_SIZE;
      const z = (tileZ + random()) * TILE_SIZE;
      const variant = Math.floor(random() * VARIANTS);
      const turn = random() * Math.PI * 2;
      const isClear = x > CLEARING.minX && x < CLEARING.maxX && z > CLEARING.minZ && z < CLEARING.maxZ;
      if (!isClear) placements.push({ kind, variant, x, z, turn });
    }
  }
  return placements;
}
