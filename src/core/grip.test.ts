import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { atModelSize } from '../shared/creature-scale';
import { PRESETS, WOLF_SPIDER as SHIPPED_WOLF_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK, type Creature } from './creature';

const WOLF_SPIDER = atModelSize(SHIPPED_WOLF_SPIDER);
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const WALL = [v(LANES.ceiling, 2, 9), v(0, 0, -1)] as const;
const CEILING = [v(LANES.ceiling, 4, 6), v(0, -1, 0)] as const;

describe('jumping and holding on after losing legs', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });
  const create = (x: number, z: number, definition = WOLF_SPIDER) =>
    createCreature({ rapier: RAPIER, world, definition, position: v(x, 0, z) });
  const run = (creature: Creature, seconds: number) => {
    for (let time = 0; time < seconds; time += TICK) creature.update(TICK);
  };
  const on = ([point, normal]: readonly [Vector3, Vector3]) => {
    const creature = create(LANES.ceiling, 0);
    expect(creature.jump(point, normal)).toBe(true);
    run(creature, 3);
    expect(creature.mode).toBe('attached');
    return creature;
  };
  const cut = (creature: Creature, ...legs: number[]) => legs.forEach((leg) => creature.sever(leg, 0));
  const isOnFloor = (creature: Creature) =>
    creature.mode === 'attached' &&
    creature.pose.bodyNodes[0]!.y < WOLF_SPIDER.stanceHeight * 1.5 &&
    new Vector3(0, 1, 0).applyQuaternion(creature.pose.orientation).y > 0.9;

  it('jumps less far', () => {
    const creature = create(3, -10);
    expect(creature.canJump(v(3, 0, 0), v(0, 1, 0))).toBe(true);
    cut(creature, 0, 3, 4);
    expect(creature.canJump(v(3, 0, 0), v(0, 1, 0))).toBe(false);
    expect(creature.canJump(v(3, 0, -8), v(0, 1, 0))).toBe(true);
  });

  it.each([
    ['a wall', WALL, [0, 3]],
    ['a ceiling', CEILING, [0]],
  ])('keeps holding %s with few legs lost', (_, place, legs) => {
    const creature = on(place);
    cut(creature, ...legs);
    run(creature, 2);
    expect(isOnFloor(creature)).toBe(false);
  });

  it.each([
    ['a wall', WALL, [0, 3, 4]],
    ['a ceiling', CEILING, [0, 3]],
    ['a wall, lying,', WALL, [0, 2, 4, 6]],
  ])('falls off %s with more lost', (_, place, legs) => {
    const creature = on(place);
    cut(creature, ...legs);
    run(creature, 4);
    expect(isOnFloor(creature)).toBe(true);
  });

  it('will not jump onto what it cannot hold', () => {
    const creature = create(LANES.ceiling, 0);
    cut(creature, 0, 3);
    expect(creature.canJump(...CEILING)).toBe(false);
  });

  it.each(PRESETS.map((preset) => [preset.id, preset] as const))('%s without legs on one side drops to the floor', (_, shipped) => {
    const creature = create(LANES.ceiling, 0, atModelSize(shipped));
    // walks up to the wall and onto it
    const upward = () => new Vector3(0, 1, 0).applyQuaternion(creature.pose.orientation).y;
    for (let time = 0; time < 8 && upward() > 0.2; time += TICK) creature.update(TICK, { x: 0, z: 0.8 });
    expect(upward()).toBeLessThanOrEqual(0.2);
    cut(creature, ...creature.pose.legs.map((_, i) => i).filter((i) => i % 2 === 0));
    run(creature, 4);
    expect(creature.mode).toBe('attached');
    // on the floor, sagging to the side without legs (balance.ts), nowhere near the wall it left
    expect(new Vector3(0, 1, 0).applyQuaternion(creature.pose.orientation).y).toBeGreaterThan(0.89);
  });
});
