import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK, type Creature, type MoveInput } from './creature';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const { stanceHeight } = WOLF_SPIDER;
const UP = v(0, 1, 0);

describe('landing', () => {
  const build = (extra?: (world: RAPIER.World) => void) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    extra?.(world);
    world.step();
    return world;
  };
  const box = (world: RAPIER.World, at: Vector3, size: Vector3) =>
    world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(at.x, at.y, at.z));
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = build();
  });
  const create = (x: number, z: number, y = 0, where = world) =>
    createCreature({ rapier: RAPIER, world: where, definition: WOLF_SPIDER, position: v(x, y, z) });

  /** flies, lands and settles; returns the largest change between two ticks */
  const watch = (creature: Creature, input?: MoveInput) => {
    const body = creature.pose.bodyNodes[0]!.clone();
    const orientation = creature.pose.orientation.clone();
    const feet = creature.pose.legs.map((leg) => leg.foot.clone());
    const most = { body: 0, turn: 0, foot: 0 };
    for (let tick = 0; tick < 480; tick++) {
      creature.update(TICK, input);
      most.body = Math.max(most.body, body.distanceTo(creature.pose.bodyNodes[0]!));
      most.turn = Math.max(most.turn, orientation.angleTo(creature.pose.orientation));
      creature.pose.legs.forEach((leg, i) => {
        most.foot = Math.max(most.foot, feet[i]!.distanceTo(leg.foot));
        feet[i]!.copy(leg.foot);
      });
      body.copy(creature.pose.bodyNodes[0]!);
      orientation.copy(creature.pose.orientation);
    }
    return most;
  };
  const expectSmooth = (creature: Creature, most: ReturnType<typeof watch>) => {
    expect(creature.mode).toBe('attached');
    expect(most.body).toBeLessThan(0.15);
    expect(most.turn).toBeLessThan(0.2);
    // fast swings and the push off stay below this; a foot set down in one tick does not
    expect(most.foot).toBeLessThan(0.4);
    expect(creature.perception.feet.filter((foot) => foot.isTouching).length).toBeGreaterThanOrEqual(5);
  };

  it.each([
    ['across the floor', [3, -10], v(3, 0, 0), UP],
    ['onto a platform', [LANES.gap, 0], v(LANES.gap, 1, 6), UP],
    ['onto a wall', [LANES.ceiling, 0], v(LANES.ceiling, 2, 9), v(0, 0, -1)],
    ['onto a ceiling', [LANES.ceiling, 0], v(LANES.ceiling, 4, 6), v(0, -1, 0)],
    ['onto the edge of a platform', [LANES.gap, 0], v(LANES.gap, 1, 4.1), UP],
  ] as const)('jumps %s without a snap', (_name, [x, z], point, normal) => {
    const creature = create(x, z);
    expect(creature.jump(point, normal)).toBe(true);
    expectSmooth(creature, watch(creature));
  });

  it('reaches for the ground before touching it', () => {
    const creature = create(3, -10);
    creature.jump(v(3, 0, -4), UP);
    let feetDown = 0;
    while (creature.mode === 'airborne') {
      creature.update(TICK);
      feetDown = creature.pose.legs.filter((leg) => leg.foot.y < 0.05).length;
    }
    expect(feetDown).toBeGreaterThanOrEqual(6);
  });

  it.each([
    ['from a ceiling', [LANES.ceiling, 0], v(LANES.ceiling, 4, 6), v(0, -1, 0)],
    ['from a wall', [LANES.ceiling, 0], v(LANES.ceiling, 2.5, 9), v(0, 0, -1)],
  ] as const)('falls %s and lands without a snap', (_name, [x, z], point, normal) => {
    const creature = create(x, z);
    creature.jump(point, normal);
    watch(creature);
    creature.letGo();
    expectSmooth(creature, watch(creature));
  });

  it('keeps running through a landing while the move input is held', () => {
    const creature = create(3, -30);
    creature.jump(v(3, 0, -24), UP);
    while (creature.mode === 'airborne') creature.update(TICK, { x: 0, z: 1 });
    const z = creature.pose.bodyNodes[0]!.z;
    creature.update(0.05, { x: 0, z: 1 });
    expect(creature.pose.bodyNodes[0]!.z - z).toBeGreaterThan(0.25);
  });

  it('refuses a target that gives the feet no support', () => {
    const where = build((w) => box(w, v(40, 2, 4), v(0.1, 0.1, 0.1)));
    expect(create(40, 0, 0, where).jump(v(40, 2, 4), UP)).toBe(false);
  });

  it('does not fly through something that appears in its path', () => {
    const where = build();
    const creature = create(40, -10, 0, where);
    expect(creature.jump(v(40, 0, 0), UP)).toBe(true);
    creature.update(0.05);
    box(where, v(40, 3, -5), v(6, 6, 0.4));
    where.step();
    watch(creature);
    expect(creature.pose.bodyNodes[0]!.z).toBeLessThan(-5);
    expect(creature.pose.bodyNodes[0]!.y).toBeGreaterThan(stanceHeight / 2);
  });
});
