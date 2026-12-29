import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { SHORE_CRAB } from '../shared/crabs';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK } from './creature';

/** largest visible gap between a foot and where it is meant to be */
const SLIP = 0.05;

describe('shore crab', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: SHORE_CRAB, position: new Vector3(lane, 0, 0) });
  it('runs sideways with its feet where they are meant to be', () => {
    const creature = create();
    let slip = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 1 });
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    const body = creature.pose.bodyNodes[0]!;
    expect(body.z).toBeGreaterThan(SHORE_CRAB.movement.speed * 2);
    expect(body.y).toBeCloseTo(SHORE_CRAB.stanceHeight, 1);
    expect(Math.abs(new Vector3(0, 0, 1).applyQuaternion(creature.pose.orientation).z)).toBeLessThan(0.1);
    expect(slip).toBeLessThan(SLIP);
  });
});
