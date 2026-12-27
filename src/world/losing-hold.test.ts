import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCreature, PRESETS, TICK, type Creature } from '../core';
import { createBreakableTrees } from './breakable-trees';
import { isHeldBy } from './losing-hold';
import { createTestFloor } from './test-floor';
import { growTree, TREES } from './tree';

const stem = growTree(TREES.old, () => 0);

describe('creatures on breaking wood', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  /** a creature that has walked up the old tree until its body is at `height` */
  const climber = (height: number) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    const trees = createBreakableTrees(RAPIER, world, () => 0);
    world.step();
    const position = new Vector3(TREES.old.x, 0, TREES.old.z - 3);
    const creature = createCreature({ rapier: RAPIER, world, definition: PRESETS[0]!, position });
    for (let time = 0; time < 10 && creature.pose.bodyNodes[0]!.y < height; time += TICK) {
      creature.update(TICK, { x: 0, z: 0.6 });
    }
    expect(creature.pose.bodyNodes[0]!.y).toBeGreaterThanOrEqual(height);
    return { trees, creature };
  };
  /** shoots the trunk at a node until it breaks; what came off */
  const fell = (trees: ReturnType<typeof createBreakableTrees>, node: number) => {
    const { position, parent } = stem[node]!;
    const middle = position.clone().lerp(stem[parent]!.position, 0.5);
    for (let shot = 0; shot < 100; shot++) {
      const broken = trees.hit(middle.clone().add(new Vector3(-4, 0, 0)), new Vector3(1, 0, 0))!.strike();
      if (broken) return broken;
    }
    throw new Error('does not break');
  };
  const settle = (creature: Creature) => {
    for (let time = 0; time < 4; time += TICK) creature.update(TICK);
  };

  it('counts as held by the piece it climbs on, and falls with it', () => {
    const { trees, creature } = climber(7);
    const broken = fell(trees, 2);
    expect(isHeldBy(creature, broken)).toBe(true);
    creature.letGo();
    settle(creature);
    expect(creature.pose.bodyNodes[0]!.y).toBeLessThan(5);
  });

  it('keeps its hold below the break', () => {
    const { trees, creature } = climber(4);
    expect(isHeldBy(creature, fell(trees, 8))).toBe(false);
  });

  it('is not held by the tree while it stands on the ground', () => {
    const { trees, creature } = climber(0);
    expect(isHeldBy(creature, fell(trees, 2))).toBe(false);
  });
});
