import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { HOUSE_CENTIPEDE } from '../shared/centipedes';
import { HARVESTMAN, SCORPION, WOLF_SPIDER, ZEBRA_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK } from './creature';

/** places on the obstacle course where a standing creature used to step without end */
const PLACES = [3.4, 4.1, 6.9, 8.3, 11.8];

describe('resting', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  it.each([WOLF_SPIDER, ZEBRA_SPIDER, HARVESTMAN, SCORPION, HOUSE_CENTIPEDE])('$id comes to rest on obstacles', (definition) => {
    for (const z of PLACES) {
      const creature = createCreature({ rapier: RAPIER, world, definition, position: new Vector3(LANES.logs, 0, z), heading: 0.3 });
      for (let time = 0; time < 2; time += TICK) creature.update(TICK);
      const body = creature.pose.bodyNodes[0]!.clone();
      const orientation = creature.pose.orientation.clone();
      let swings = 0;
      for (let time = 0; time < 1; time += TICK) {
        creature.update(TICK);
        swings += creature.pose.legs.filter((leg) => leg.isSwinging).length;
      }
      expect({ z, swings }).toEqual({ z, swings: 0 });
      expect(creature.pose.bodyNodes[0]!.distanceTo(body)).toBeLessThan(0.01);
      expect(creature.pose.orientation.angleTo(orientation)).toBeLessThan(0.01);
    }
  });

  it('breathes with its rear while it stands', () => {
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3(0, 0, -5), heading: 0 });
    for (let time = 0; time < 2; time += TICK) creature.update(TICK);
    const heights: number[] = [];
    for (let time = 0; time < 4; time += TICK) {
      creature.update(TICK);
      heights.push(creature.pose.bodyNodes[1]!.y - creature.pose.bodyNodes[0]!.y);
    }
    const range = Math.max(...heights) - Math.min(...heights);
    expect(range).toBeGreaterThan(0.005);
    expect(range).toBeLessThan(0.05);
  });
});
