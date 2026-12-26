import { beforeAll, describe, expect, it } from 'vitest';
import { buildTileArrays, N } from '../world/suspension/shared/tileGeometry';
import { useTerrain } from '../world/terrain';
import { buildPatch, isOffCenter, PATCH_CELLS, PATCH_SIZE, snapToPatch } from './lawn-patch';

describe('lawn patch', () => {
  beforeAll(() => void useTerrain());

  it('lies exactly on the finest terrain tile', () => {
    const tile = buildTileArrays(0, 2, 4);
    // a patch as wide as a tile, around the middle of that tile
    const patch = buildPatch(2.5 * PATCH_SIZE, 4.5 * PATCH_SIZE);
    for (let j = 0; j <= N; j += 7) {
      for (let i = 0; i <= N; i += 7) {
        const inTile = tile.position[(j * (N + 1) + i) * 3 + 1]!;
        const inPatch = patch.position[(j * (PATCH_CELLS + 1) + i) * 3 + 1]!;
        expect(inPatch).toBeCloseTo(inTile, 4);
      }
    }
  });

  it('keeps a creature near its center', () => {
    for (const x of [0, 1.1, -7.9, 1234.5]) expect(isOffCenter(x, snapToPatch(x))).toBe(false);
    expect(isOffCenter(5, 0)).toBe(true);
  });
});
