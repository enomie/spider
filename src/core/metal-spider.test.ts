import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { METAL_SPIDER as SHIPPED_METAL_SPIDER } from '../shared/metal-spider';
import { PRESETS } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { atModelSize } from '../shared/creature-scale';
import { createCreature, TICK } from './creature';

const METAL_SPIDER = atModelSize(SHIPPED_METAL_SPIDER);

/** largest visible gap between a foot and where it is meant to be */
const SLIP = 0.05;
/** further than a foot moves in one tick by swinging */
const MOST_PER_TICK = 0.45;

describe('metal spider', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: METAL_SPIDER, position: new Vector3(lane, 0, 0) });

  it('is a buildable preset with a dome, a pod and four legs', () => {
    expect(PRESETS).toContain(SHIPPED_METAL_SPIDER);
    expect(validateDefinition(METAL_SPIDER)).toEqual([]);
    expect(METAL_SPIDER.body.map(({ shape }) => shape)).toEqual(['dome', 'pod']);
    expect(METAL_SPIDER.legs).toHaveLength(2);
  });

  it('runs ahead with its feet where they are meant to be', () => {
    const creature = create();
    let slip = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 1 });
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    const body = creature.pose.bodyNodes[0]!;
    expect(body.z).toBeGreaterThan(METAL_SPIDER.movement.speed * 2);
    expect(body.y).toBeCloseTo(METAL_SPIDER.stanceHeight, 1);
    expect(slip).toBeLessThan(SLIP);
  });

  it('keeps its feet in place at its shipped size, on open ground', () => {
    const open = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    open.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
    open.step();
    const creature = createCreature({ rapier: RAPIER, world: open, definition: SHIPPED_METAL_SPIDER });
    let slip = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 1 });
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    expect(slip).toBeLessThan(SLIP * SHIPPED_METAL_SPIDER.scale!);
  });

  it('climbs the wall', () => {
    const creature = create(LANES.ceiling);
    let isOnWall = false;
    for (let time = 0; time < 6; time += TICK) {
      creature.update(TICK, { x: 0, z: 0.8 });
      const up = new Vector3(0, 1, 0).applyQuaternion(creature.pose.orientation);
      isOnWall ||= up.z < -0.9 && creature.pose.bodyNodes[0]!.y > 1.5;
    }
    expect(isOnWall).toBe(true);
  });

  it.each(Object.entries(LANES))('moves no foot in a jump on the %s lane', (_name, lane) => {
    const creature = create(lane);
    const feet = creature.pose.legs.map((leg) => leg.foot.clone());
    let most = 0;
    for (let tick = 0; tick < 600; tick++) {
      creature.update(TICK, { x: 0, z: 1 });
      creature.pose.legs.forEach((leg, i) => {
        most = Math.max(most, feet[i]!.distanceTo(leg.foot));
        feet[i]!.copy(leg.foot);
      });
    }
    expect(most).toBeLessThan(MOST_PER_TICK);
  });
});
