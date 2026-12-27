import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCreature, PRESETS, TICK, type CreatureDefinition } from '../core';
import { woodCapsules } from '../plants/core';
import { createPlantColliders } from './plant-colliders';
import { createTestFloor } from './test-floor';
import { growTree, MIN_WOOD_RADIUS, TREES, type Tree } from './tree';

/** highest point the body reaches when the creature walks into the trunk */
function climb(definition: CreatureDefinition, tree: Tree): number {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  const nodes = growTree({ ...tree, x: 0, z: 3 }, () => 0);
  createPlantColliders(RAPIER, world, woodCapsules(nodes, MIN_WOOD_RADIUS));
  world.step();
  const creature = createCreature({ rapier: RAPIER, world, definition, position: new Vector3() });
  let highest = 0;
  for (let time = 0; time < 8; time += TICK) {
    creature.update(TICK, { x: 0, z: 0.6 });
    highest = Math.max(highest, creature.pose.bodyNodes[0]!.y);
  }
  return highest;
}

const creatures = PRESETS.map((definition) => [definition.id, definition] as const);

describe('creatures on a tree', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  // ants lose their hold on the thin trunk, and the metal spider and the tanker are too big for it
  it.each(creatures.filter(([id]) => !/^ant|metal|tanker/i.test(id)))('%s climbs the young tree', (_id, definition) => {
    expect(climb(definition, TREES.young)).toBeGreaterThan(6);
  });

  it.each(creatures)('%s climbs the old tree', (_id, definition) => {
    expect(climb(definition, TREES.old)).toBeGreaterThan(6);
  });
});
