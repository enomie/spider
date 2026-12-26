import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { SHORE_CRAB } from '../shared/crabs';
import { PRESETS } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature, TICK, type Creature } from './creature';

/** largest visible gap between a foot and where it is meant to be */
const SLIP = 0.05;
/** further than a foot moves in one tick by swinging */
const MOST_PER_TICK = 0.45;

describe('shore crab', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: SHORE_CRAB, position: new Vector3(lane, 0, 0) });
  const tipsOf = ({ definition, pose }: Creature, tip: string) =>
    expandAppendages(definition).flatMap((chain, i) => (chain.definition.tip === tip ? [pose.appendages[i]!.points] : []));

  it('is a buildable preset with one wide flat body and four walking pairs, walking sideways', () => {
    expect(PRESETS).toContain(SHORE_CRAB);
    expect(validateDefinition(SHORE_CRAB)).toEqual([]);
    const [width, height, length] = SHORE_CRAB.body[0]!.size;
    expect(SHORE_CRAB.body).toHaveLength(1);
    expect(width).toBeGreaterThan(length);
    expect(height).toBeLessThan(length / 2);
    expect(SHORE_CRAB.legs).toHaveLength(4);
    expect(SHORE_CRAB.movement.travelAngle).toBe(90);
  });

  it('has a larger and a smaller pincer in front, and eyes on stalks', () => {
    const creature = create();
    const head = creature.pose.bodyNodes[0]!;
    const pincers = tipsOf(creature, 'pincer').map((points) => points.at(-1)!);
    expect(pincers).toHaveLength(2);
    expect((pincers[0]!.x - head.x) * (pincers[1]!.x - head.x)).toBeLessThan(0);
    for (const tip of pincers) expect(tip.z).toBeGreaterThan(head.z + SHORE_CRAB.body[0]!.size[2] / 2);
    const [large, small] = (SHORE_CRAB.appendages ?? []).filter(({ tip }) => tip === 'pincer');
    expect(large!.tipThickness).toBeGreaterThan(small!.tipThickness! * 1.3);
    const eyes = tipsOf(creature, 'eye');
    expect(eyes).toHaveLength(2);
    for (const points of eyes) expect(points.at(-1)!.y).toBeGreaterThan(head.y + SHORE_CRAB.body[0]!.size[1] / 2);
  });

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
