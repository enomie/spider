import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS, WOLF_SPIDER } from '../shared/presets';
import { createCreature, type Creature } from './creature';

describe('balance after losing legs', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(500, 0.5, 500));
    world.step();
  });
  const create = (definition = WOLF_SPIDER) => createCreature({ rapier: RAPIER, world, definition });
  const run = (creature: Creature, frames = 120, z = 0) => {
    for (let i = 0; i < frames; i++) creature.update(1 / 60, { x: 0, z });
  };
  const height = (creature: Creature) => creature.pose.bodyNodes[0]!.y;
  /** height of the left side of the body over its right side: left is +x */
  const roll = (creature: Creature) => new Vector3(1, 0, 0).applyQuaternion(creature.pose.bodyOrientations[0]!).y;
  /** height of the front over the rear */
  const pitch = (creature: Creature) => new Vector3(0, 0, 1).applyQuaternion(creature.pose.bodyOrientations[0]!).y;
  /** legs are ordered pair by pair, left before right */
  const cut = (creature: Creature, ...legs: number[]) => legs.forEach((leg) => creature.sever(leg, 0));

  it('leans toward the side that lost legs and sinks', () => {
    const creature = create();
    const before = height(creature);
    cut(creature, 0, 2);
    run(creature);
    expect(roll(creature)).toBeLessThan(-0.05);
    expect(height(creature)).toBeLessThan(before);
    expect(creature.isDowned).toBe(false);
  });

  it('dips at the front when the front legs are gone', () => {
    const creature = create();
    cut(creature, 0, 1);
    run(creature);
    expect(pitch(creature)).toBeLessThan(-0.05);
  });

  it.each([
    ['one side', [0, 2, 4, 6]],
    ['most legs', [0, 1, 2, 3, 4]],
  ])('lies down and stays put without %s', (_, legs) => {
    const creature = create();
    const standing = height(creature);
    cut(creature, ...legs);
    run(creature);
    expect(creature.isDowned).toBe(true);
    expect(height(creature)).toBeLessThan(standing - WOLF_SPIDER.stanceHeight * 0.3);
    const at = creature.pose.bodyNodes[0]!.clone();
    run(creature, 120, 1);
    expect(creature.pose.bodyNodes[0]!.distanceTo(at)).toBeLessThan(0.1);
    expect(creature.jump(new Vector3(0, 0.5, 2), new Vector3(0, 1, 0))).toBe(false);
  });

  it('stands again once healed', () => {
    const creature = create();
    const standing = height(creature);
    cut(creature, 0, 2, 4, 6);
    run(creature);
    creature.heal();
    run(creature);
    expect(creature.isDowned).toBe(false);
    expect(height(creature)).toBeCloseTo(standing, 1);
    expect(roll(creature)).toBeCloseTo(0, 1);
  });

  it.each(PRESETS.map((preset) => [preset.id, preset] as const))('%s goes down without any legs', (_, definition) => {
    const creature = create(definition);
    const standing = height(creature);
    cut(creature, ...creature.pose.legs.map((_, i) => i));
    run(creature);
    expect(creature.isDowned).toBe(true);
    expect(height(creature)).toBeLessThan(standing);
  });
});
