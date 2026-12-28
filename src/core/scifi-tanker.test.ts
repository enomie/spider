import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { PRESETS } from '../shared/presets';
import { atModelSize, LIVING_SCALE } from '../shared/creature-scale';
import { SCIFI_TANKER, SCIFI_WARRIOR } from '../shared/scifi-bugs';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK } from './creature';

const SCALE = SCIFI_TANKER.scale!;
/** largest visible gap between a planted foot and its foothold, at size factor 1 */
const SLIP = 0.05;

describe('scifi tanker', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: SCIFI_TANKER, position: new Vector3(lane, 0, 0) });
  it('is a buildable preset with six legs, far bigger than the warrior', () => {
    expect(PRESETS).toContain(SCIFI_TANKER);
    expect(validateDefinition(SCIFI_TANKER)).toEqual([]);
    expect(SCIFI_TANKER.legs).toHaveLength(3);
    expect(atModelSize(SCIFI_TANKER).stanceHeight * SCALE).toBeGreaterThan(2 * atModelSize(SCIFI_WARRIOR).stanceHeight * LIVING_SCALE);
  });

  // on open ground: the obstacle course is built for creatures of model size
  it('runs ahead with its feet in place', () => {
    const creature = create();
    let slip = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 1 });
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    expect(creature.pose.bodyNodes[0]!.z).toBeGreaterThan(SCIFI_TANKER.movement.speed * 2);
    expect(slip).toBeLessThan(SLIP * SCALE);
  });

  it('climbs the wall', () => {
    createObstacleCourse(RAPIER, world);
    world.step();
    const creature = create(LANES.ceiling);
    let isOnWall = false;
    for (let time = 0; time < 6; time += TICK) {
      creature.update(TICK, { x: 0, z: 0.8 });
      const up = new Vector3(0, 1, 0).applyQuaternion(creature.pose.orientation);
      isOnWall ||= up.z < -0.9 && creature.pose.bodyNodes[0]!.y > 1.5;
    }
    expect(isOnWall).toBe(true);
  });
});
