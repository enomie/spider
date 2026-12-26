import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createTuftGeometry, TUFT_KINDS } from '../plants/render/tufts';
import { atModelSize } from '../shared/creature-scale';
import { WOLF_SPIDER } from '../shared/presets';
import { meadowAround } from './meadow-layout';
import { paintSoil, SOIL_MAP_SIZE, SOIL_MAP_TEXELS, soilSpotsAround } from './soil-map';

describe('soil', () => {
  it('is inside its edge around a plant and nowhere far from one', () => {
    const map = new Uint8Array(SOIL_MAP_TEXELS ** 2);
    paintSoil(map, 0, 0, [{ x: 0, z: 0, radius: 2 }]);
    const at = (x: number) => {
      const texel = SOIL_MAP_SIZE / SOIL_MAP_TEXELS;
      const index = (value: number) => Math.floor((value + SOIL_MAP_SIZE / 2) / texel);
      return map[index(0) * SOIL_MAP_TEXELS + index(x)]!;
    };
    expect(at(1.5)).toBeGreaterThan(128);
    expect(at(2.6)).toBeLessThan(128);
    expect(at(10)).toBe(0);
  });

  it('lies under the trees of the forest', () => {
    expect(soilSpotsAround(200, 0).length).toBeGreaterThan(20);
  });
});

describe('meadow', () => {
  it('has all three tufts, the same ones on the same ground', () => {
    const spots = meadowAround(100, 100, 12);
    expect(new Set(spots.map((spot) => spot.kind))).toEqual(new Set(TUFT_KINDS));
    const again = meadowAround(101, 100, 12);
    const shared = spots.filter((spot) => Math.hypot(spot.x - 101, spot.z - 100) <= 12);
    expect(again).toEqual(expect.arrayContaining(shared));
  });

  it.each(TUFT_KINDS)('%s stays lower than a spider of model size', (kind) => {
    const top = new Box3().setFromBufferAttribute(createTuftGeometry(kind).getAttribute('position') as never).getSize(new Vector3()).y;
    expect(top * 1.2).toBeLessThan(atModelSize(WOLF_SPIDER).stanceHeight);
  });
});
