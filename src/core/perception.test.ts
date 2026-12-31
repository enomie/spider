import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createCreature, TICK } from './creature';
import { createPerception } from './perception';
import { createSurface } from './surface';
import { WORLD_UP } from './math';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const HEIGHT = 0.3;
const FORWARD = v(0, 0, 1);

describe('perception', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  /** boxes as [center, size] */
  const build = (...boxes: [Vector3, Vector3][]) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const colliders = boxes.map(([at, size]) =>
      world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(at.x, at.y, at.z)),
    );
    world.step();
    return { world, colliders };
  };
  const ground = (from: number, to: number, top = 0): [Vector3, Vector3] => [
    v(0, top - 0.5, (from + to) / 2),
    v(10, 1, to - from),
  ];

  const look = (...boxes: [Vector3, Vector3][]) =>
    createPerception(createSurface(RAPIER, build(...boxes).world)).lookAhead(v(0, HEIGHT, 0), WORLD_UP, FORWARD, 4, HEIGHT);

  it('sees a clear way', () => {
    expect(look(ground(-5, 5))).toBeNull();
  });

  it.each([
    ['wall', [ground(-5, 5), [v(0, 1, 1.1), v(4, 2, 0.2)]], 1],
    ['step', [ground(-5, 5), [v(0, 0.1, 1.5), v(4, 0.2, 1)]], 1.05],
    ['drop', [ground(-5, 0.8)], 0.875],
    ['gap', [ground(-5, 0.6), ground(1.1, 5)], 0.7],
  ] as [string, [Vector3, Vector3][], number][])('sees a %s ahead', (kind, boxes, distance) => {
    const seen = look(...boxes);
    expect(seen?.kind).toBe(kind);
    expect(Math.abs(seen!.distance - distance)).toBeLessThan(0.2);
  });

  const spawn = (world: RAPIER.World, y = 0) =>
    createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: v(0, y, 0) });

  it('feels every standing foot and notices ground that disappears', () => {
    const { world, colliders } = build(ground(-5, 5), ground(-5, 5, -0.4));
    const creature = spawn(world);
    creature.update(0.1);
    expect(creature.perception.feet.every((foot) => foot.isTouching)).toBe(true);
    expect(creature.perception.body.distance).toBeCloseTo(WOLF_SPIDER.stanceHeight, 1);
    world.removeCollider(colliders[0]!, false);
    world.step();
    creature.update(TICK);
    expect(creature.perception.feet.some((foot) => foot.isTouching)).toBe(false);
  });

  it('foretells where and when a jump and a fall end', () => {
    const { world } = build(ground(-5, 15));
    const creature = spawn(world);
    expect(creature.jump(v(0, 0, 4), WORLD_UP)).toBe(true);
    for (const isFall of [false, true]) {
      if (isFall) creature.letGo();
      creature.update(TICK);
      const { impact } = creature.perception;
      expect(impact).not.toBeNull();
      expect(impact!.point.y).toBeCloseTo(0, 2);
      let elapsed = 0;
      while (creature.mode === 'airborne' && elapsed < 3) {
        creature.update(TICK);
        elapsed += TICK;
      }
      // contact happens when the body is still a stance height away, or at the end of the arc
      expect(Math.abs(elapsed - impact!.time)).toBeLessThan(0.2);
      expect(creature.perception.impact).toBeNull();
      for (let i = 0; i < 5; i++) creature.update(0.1);
    }
  });

  it('collects rays only for the debug view', () => {
    const creature = spawn(build(ground(-5, 5)).world);
    creature.update(0.1, { x: 0, z: 1 });
    expect(creature.perception.rays).toHaveLength(0);
    creature.setDebug(true);
    creature.update(0.1, { x: 0, z: 1 });
    expect(creature.perception.rays.length).toBeGreaterThan(0);
  });
});
