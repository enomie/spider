import { CELL } from '../world/suspension/shared/config';
import { terrain } from '../world/suspension/shared/terrain';
import { sampleGrid } from '../world/suspension/shared/terrainHeight';

/** cells per side of the lawn patch */
export const PATCH_CELLS = 64;
export const PATCH_SIZE = PATCH_CELLS * CELL;
/** the patch is rebuilt once the creature is this far from its center, meters */
const MAX_OFFSET = 2;

/** absolute position of a patch center; on the terrain grid, so both surfaces share their vertices */
export const snapToPatch = (value: number): number => Math.round(value / MAX_OFFSET) * MAX_OFFSET;

export const isOffCenter = (value: number, center: number): boolean => Math.abs(value - center) > MAX_OFFSET;

/**
 * Heights and road coverage of the patch around an absolute center: the same samples and diagonal as the finest
 * terrain tiles. Positions are relative to the center.
 */
export function buildPatch(centerX: number, centerZ: number) {
  const x0 = centerX - PATCH_SIZE / 2;
  const z0 = centerZ - PATCH_SIZE / 2;
  const side = PATCH_CELLS + 1;
  const heights = sampleGrid(x0, z0, CELL, PATCH_CELLS);
  const position = new Float32Array(side * side * 3);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const k = j * side + i;
      position.set([i * CELL - PATCH_SIZE / 2, heights[k]!, j * CELL - PATCH_SIZE / 2], k * 3);
    }
  }
  const road = Float32Array.from(terrain().sampleMask('roadVis', x0, z0, CELL, PATCH_CELLS));
  return { position, road };
}

export function buildPatchIndex(): number[] {
  const side = PATCH_CELLS + 1;
  const index: number[] = [];
  for (let j = 0; j < PATCH_CELLS; j++) {
    for (let i = 0; i < PATCH_CELLS; i++) {
      const a = j * side + i;
      const b = a + 1;
      const d = a + side;
      index.push(a, d, b, b, d, d + 1);
    }
  }
  return index;
}
