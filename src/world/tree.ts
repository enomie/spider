import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3, type Group } from 'three';
import { growPlant, placeLeaves, placeOrgans, PLANT_PRESETS, woodCapsules, type PlantDefinition } from '../plants/core';
import { createPlantField } from '../plants/render/plant-field';
import { createPlantColliders } from './plant-colliders';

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

/** The trees of the spider world, drawn together, standing on the ground `groundAt` reports. */
export function createTrees(rapier: typeof RAPIER, world: RAPIER.World, groundAt: (x: number, z: number) => number): Group {
  const plants = Object.values(TREES).map((tree) => {
    const nodes = growTree(tree, groundAt);
    createPlantColliders(rapier, world, woodCapsules(nodes, MIN_WOOD_RADIUS));
    const { leafShape: shape, leafDroop: droop } = tree.definition.settings;
    return { nodes, organs: placeOrgans(nodes, tree.definition, tree.seed), foliage: { leaves: placeLeaves(nodes, tree.definition, tree.seed), shape, droop } };
  });
  return createPlantField(plants).object;
}
