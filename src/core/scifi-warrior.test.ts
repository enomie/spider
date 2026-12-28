import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { PRESETS } from '../shared/presets';
import { atModelSize, LIVING_SCALE, scaleCreature } from '../shared/creature-scale';
import { SCIFI_WARRIOR as SHIPPED_WARRIOR } from '../shared/scifi-bugs';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature, TICK } from './creature';

/** at the size of the living creatures, which the obstacle course is built for */
const SCIFI_WARRIOR = scaleCreature(atModelSize(SHIPPED_WARRIOR), LIVING_SCALE);
const SCALE = SCIFI_WARRIOR.scale!;
/** largest visible gap between a planted foot and its foothold, at size factor 1 */
const SLIP = 0.05;

describe('scifi warrior', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: SCIFI_WARRIOR, position: new Vector3(lane, 0, 0) });
  const bladeTips = (creature: ReturnType<typeof create>) =>
    expandAppendages(SCIFI_WARRIOR).flatMap((chain, i) =>
      chain.definition.tip === 'blade' ? [creature.pose.appendages[i]!.points.at(-1)!] : [],
    );

  it('is a buildable preset with four walking legs and two blade arms', () => {
    expect(PRESETS).toContain(SHIPPED_WARRIOR);
    expect(validateDefinition(SCIFI_WARRIOR)).toEqual([]);
    expect(SCIFI_WARRIOR.legs).toHaveLength(2);
    const creature = create();
    creature.update(TICK);
    expect(bladeTips(creature)).toHaveLength(2);
    for (const tip of bladeTips(creature)) expect(tip.y).toBeGreaterThan(creature.pose.bodyNodes[0]!.y);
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
    expect(creature.pose.bodyNodes[0]!.z).toBeGreaterThan(SCIFI_WARRIOR.movement.speed * 2);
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

  it('raises its blades at something close', () => {
    const height = (toward: Vector3 | null) => {
      const creature = create();
      creature.look(toward);
      for (let time = 0; time < 2; time += TICK) creature.update(TICK);
      return bladeTips(creature).reduce((sum, tip) => sum + tip.y, 0) / 2;
    };
    expect(height(new Vector3(-20, 0, 0.9 * SCALE))).toBeGreaterThan(height(null) + 0.1 * SCALE);
  });

  // on open ground: the obstacle course is far too small for it
  it('stands about six meters high and runs as a giant', () => {
    const open = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, open);
    open.step();
    const creature = createCreature({ rapier: RAPIER, world: open, definition: SHIPPED_WARRIOR });
    let slip = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 1 });
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    const top = Math.max(...creature.pose.appendages.flatMap(({ points }) => points.map(({ y }) => y)));
    expect(top).toBeGreaterThan(5);
    expect(top).toBeLessThan(7);
    expect(creature.pose.bodyNodes[0]!.z).toBeGreaterThan(SHIPPED_WARRIOR.movement.speed * 2);
    expect(slip).toBeLessThan(SLIP * SHIPPED_WARRIOR.scale!);
  });
});
