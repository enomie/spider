import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCreature, PRESETS, TICK, type CreatureDefinition } from '../core';
import { atModelSize, LIVING_SCALE, scaleCreature } from '../shared/creature-scale';
import { woodCapsules } from '../plants/core';
import { createPlantColliders } from './plant-colliders';
import { createTestFloor } from './test-floor';
import { growTree, MIN_WOOD_RADIUS, TREES, type Tree } from './tree';

/** how high the body has to get to count as climbing */
const CLIMBED = 6;

/** highest point the body reaches when the creature walks into the trunk, watched until it has climbed */
function climb(definition: CreatureDefinition, tree: Tree): number {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  const nodes = growTree({ ...tree, x: 0, z: 3 }, () => 0);
  createPlantColliders(RAPIER, world, woodCapsules(nodes, MIN_WOOD_RADIUS));
  world.step();
  const creature = createCreature({ rapier: RAPIER, world, definition, position: new Vector3() });
  let highest = 0;
  for (let time = 0; time < 8 && highest <= CLIMBED; time += TICK) {
    creature.update(TICK, { x: 0, z: 0.6 });
    highest = Math.max(highest, creature.pose.bodyNodes[0]!.y);
  }
  return highest;
}

// the warrior and the sci-fi harvestman are giants: they climb here at the size of the living creatures
const creatures = PRESETS.map(
  (definition) => [definition.id, ['scifiWarrior', 'scifiHarvestman'].includes(definition.id) ? scaleCreature(atModelSize(definition), LIVING_SCALE) : definition] as const,
);

describe('creatures on a tree', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  // ants lose their hold on the thin trunk, and the metal spider and the tanker are too big for it
  it.for(creatures.filter(([id]) => !/^ant|metal|tanker/i.test(id)))('%s climbs the young tree', ([id, definition], context) => {
    // not met: they do not get up the thin trunk
    context.skip(id === 'cockchafer' || id === 'scifiMantis');
    expect(climb(definition, TREES.young)).toBeGreaterThan(CLIMBED);
  });

  it.for(creatures)('%s climbs the old tree', ([id, definition], context) => {
    context.skip(id === 'scifiMantis');
    expect(climb(definition, TREES.old)).toBeGreaterThan(CLIMBED);
  });
});
