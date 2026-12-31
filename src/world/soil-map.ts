import { MathUtils } from 'three';
import { placementsOf, TILE_SIZE } from './forest-layout';
import { TREES } from './tree';
import type { PresetName } from '../plants/core';

/** edge of the square of ground the map covers, meters, and its texels per side */
export const SOIL_MAP_SIZE = 96;
export const SOIL_MAP_TEXELS = 384;
/** the map is repainted once the creature is this far from its center along an axis, meters */
export const SOIL_MAP_OFFSET = 16;
/** soil shrinks away between these distances to the creature, meters; all of it before the edge of the map */
export const SOIL_FADE = { from: 22, to: 30 };
/** a texel holds how far inside its patch it is, this many meters to either side of the edge */
export const SOIL_SPREAD = 1;

/** radius of bare soil around each kind, meters */
const SOIL_RADIUS: Record<PresetName, number> = {
  broadleaf: 2.4, spruce: 3, willow: 2.4, sapling: 1.2, shrub: 1, bamboo: 0.8, herb: 0.45,
  birch: 1.8, pine: 2.4, fern: 1, tussock: 0.5,
};
const TREE_RADIUS = 2.6;

export interface SoilSpot {
  /** absolute position */
  x: number;
  z: number;
  radius: number;
}

/** the patches around an absolute position that reach into the map centred there */
export function soilSpotsAround(x: number, z: number): SoilSpot[] {
  const range = Math.ceil(SOIL_MAP_SIZE / 2 / TILE_SIZE);
  const spots: SoilSpot[] = Object.values(TREES).map((tree) => ({ x: tree.x, z: tree.z, radius: TREE_RADIUS }));
  for (let tileX = Math.floor(x / TILE_SIZE) - range; tileX <= Math.floor(x / TILE_SIZE) + range; tileX++) {
    for (let tileZ = Math.floor(z / TILE_SIZE) - range; tileZ <= Math.floor(z / TILE_SIZE) + range; tileZ++) {
      for (const { kind, x: atX, z: atZ } of placementsOf(tileX, tileZ)) {
        spots.push({ x: atX, z: atZ, radius: SOIL_RADIUS[kind] });
      }
    }
  }
  return spots;
}

/** Fills the map centred on (centerX, centerZ): 128 is the edge of a patch, more is inside. */
export function paintSoil(map: Uint8Array, centerX: number, centerZ: number, spots: readonly SoilSpot[]): void {
  map.fill(0);
  const texel = SOIL_MAP_SIZE / SOIL_MAP_TEXELS;
  const left = centerX - SOIL_MAP_SIZE / 2;
  const top = centerZ - SOIL_MAP_SIZE / 2;
  const clamp = (value: number) => MathUtils.clamp(value, 0, SOIL_MAP_TEXELS - 1);
  for (const { x, z, radius } of spots) {
    const reach = radius + SOIL_SPREAD;
    if (x + reach < left || z + reach < top || x - reach > left + SOIL_MAP_SIZE || z - reach > top + SOIL_MAP_SIZE) {
      continue;
    }
    for (let j = clamp(Math.floor((z - reach - top) / texel)); j <= clamp(Math.ceil((z + reach - top) / texel)); j++) {
      for (let i = clamp(Math.floor((x - reach - left) / texel)); i <= clamp(Math.ceil((x + reach - left) / texel)); i++) {
        const away = Math.hypot(left + (i + 0.5) * texel - x, top + (j + 0.5) * texel - z);
        const value = Math.round(255 * Math.min(1, Math.max(0, 0.5 + (radius - away) / (2 * SOIL_SPREAD))));
        const at = j * SOIL_MAP_TEXELS + i;
        if (value > map[at]!) map[at] = value;
      }
    }
  }
}
