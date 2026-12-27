import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { PRESETS } from '../shared/presets';
import { SCIFI_MANTIS } from '../shared/scifi-bugs';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature, TICK } from './creature';

const SCALE = SCIFI_MANTIS.scale!;
/** largest visible gap between a planted foot and its foothold, at size factor 1 */
const SLIP = 0.05;

describe('scifi mantis', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: SCIFI_MANTIS, position: new Vector3(lane, 0, 0) });
  const bladeTips = (creature: ReturnType<typeof create>) =>
    expandAppendages(SCIFI_MANTIS).flatMap((chain, i) =>
      chain.definition.tip === 'blade' ? [creature.pose.appendages[i]!.points.at(-1)!] : [],
    );

  it('is a buildable preset with four walking legs, two catching arms and a raised head', () => {
    expect(PRESETS).toContain(SCIFI_MANTIS);
    expect(validateDefinition(SCIFI_MANTIS)).toEqual([]);
    expect(SCIFI_MANTIS.legs).toHaveLength(2);
    const creature = create();
    creature.update(TICK);
    expect(bladeTips(creature)).toHaveLength(2);
    const [head, , bearer] = creature.pose.bodyNodes;
    expect(head!.y).toBeGreaterThan(bearer!.y + 0.3 * SCALE);
    // folded: the points stay off the ground
    for (const tip of bladeTips(creature)) expect(tip.y).toBeGreaterThan(0.1 * SCALE);
  });

  it('runs ahead with its feet in place', () => {
    const creature = create();
    let slip = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 1 });
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    expect(creature.pose.bodyNodes[0]!.z).toBeGreaterThan(SCIFI_MANTIS.movement.speed * 2);
    expect(slip).toBeLessThan(SLIP * SCALE);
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

  it('raises its arms at something close', () => {
    const height = (toward: Vector3 | null) => {
      const creature = create();
      creature.look(toward);
      for (let time = 0; time < 2; time += TICK) creature.update(TICK);
      return bladeTips(creature).reduce((sum, tip) => sum + tip.y, 0) / 2;
    };
    expect(height(new Vector3(-20, 0, 0.7 * SCALE))).toBeGreaterThan(height(null) + 0.1 * SCALE);
  });
});
