import { Vector3 } from 'three';
import { growPlant, PLANT_PRESETS, type PlantDefinition } from '../plants/core';

/** thinner wood has no collider: creatures pass through twigs */
export const MIN_WOOD_RADIUS = 0.12;

export interface Tree {
  x: number;
  z: number;
  seed: number;
  /** the plants are grown to human measure; next to creatures this large a tree has to be bigger */
  scale: number;
  definition: PlantDefinition;
}

const { broadleaf } = PLANT_PRESETS;

export const TREES = {
  /** beside the start, between the lane of logs and the lane with the gap */
  young: { x: 4, z: 3, seed: 1, scale: 3, definition: broadleaf },
  /** on the other side, thick enough for the ants */
  old: {
    x: -4,
    z: 4,
    seed: 2,
    scale: 4,
    definition: { ...broadleaf, settings: { ...broadleaf.settings, thickness: 1.8 } },
  },
} satisfies Record<string, Tree>;

export function growTree({ x, z, seed, scale, definition }: Tree, groundAt: (x: number, z: number) => number) {
  const point = new Vector3(x, groundAt(x, z), z);
  return growPlant(definition, seed, { point, up: new Vector3(0, 1, 0), scale });
}
