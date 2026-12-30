import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const DT = 1 / 60;
const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);
/** a block to walk off: its top and where it ends */
const TOP = 1;
const EDGE = 1;

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [{ size: [3, TOP, 3], position: [90, TOP / 2, EDGE - 1.5] }]);
  world.step();
});

describe('humanoid walking off a height', () => {
  it('takes both feet along under itself, not leaving them behind on the top', () => {
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(90, TOP, 0) });
    const run = Array.from({ length: 3 / DT }, () => {
      humanoid.update(DT, { x: 0, z: 1 });
      const poses = humanoid.pose();
      return {
        isAirborne: humanoid.isAirborne,
        hip: poses[at('pelvis')]!.start.clone(),
        toes: ['Left', 'Right'].map((side) => poses[at(`hindToes${side}`)]!.start.clone()),
      };
    });
    const flight = run.filter((s) => s.isAirborne);
    expect(flight.length).toBeGreaterThan(0);
    // shortly after leaving the top the feet are under it again
    for (const s of flight.slice(Math.round(0.2 / DT))) {
      for (const toe of s.toes) {
        expect(s.hip.z - toe.z).toBeLessThan(0.25);
        expect(s.hip.y - toe.y).toBeGreaterThan(0.45);
      }
    }
    expect(run.at(-1)!.hip.y).toBeLessThan(TOP);
  });
});
