import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { SHORE_CRAB } from '../shared/crabs';
import { SCORPION } from '../shared/presets';
import type { CreatureDefinition } from '../shared/creature-definition';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature, TICK } from './creature';

describe('threat', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  /** mean height of the pincer tips after looking at a point for a while */
  const pincerHeight = (definition: CreatureDefinition, toward: Vector3 | null) => {
    const creature = createCreature({ rapier: RAPIER, world, definition, position: new Vector3(-20, 0, 0) });
    creature.look(toward);
    for (let time = 0; time < 2; time += TICK) creature.update(TICK);
    const tips = expandAppendages(definition).flatMap((chain, i) =>
      chain.definition.tip === 'pincer' ? [creature.pose.appendages[i]!.points.at(-1)!.y] : [],
    );
    return tips.reduce((sum, y) => sum + y, 0) / tips.length;
  };

  it.each([SHORE_CRAB, SCORPION])('raises the pincers of the $id at something close, not at something far', (definition) => {
    const calm = pincerHeight(definition, null);
    expect(pincerHeight(definition, new Vector3(-20, 0, 1.2 * definition.scale!))).toBeGreaterThan(calm + 0.1 * definition.scale!);
    expect(pincerHeight(definition, new Vector3(-20, 0, 12))).toBeLessThan(calm + 0.05);
  });
});
