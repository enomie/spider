import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { TIGER } from '../shared/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';
import { TIGER_MOTION } from '../shared/tiger-motion';

describe('tiger in a curve', () => {
  it('sets its paws wider apart than straight ahead', async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments: buildSkeleton(TIGER), position: new Vector3(10, 0, 0) });
    const side = new Vector3();
    /** mean distance between left and right paws across the body, walking with the heading turning `rate` radians per second */
    let heading = 0;
    const width = (rate: number): number => {
      let sum = 0;
      let count = 0;
      for (let tick = 0; tick < 360; tick++) {
        heading += rate / 60;
        tiger.update(1 / 60, { x: Math.sin(heading), z: Math.cos(heading) });
        if (tick < 120) continue;
        side.set(Math.cos(tiger.heading), 0, -Math.sin(tiger.heading));
        for (const [left, right] of [[0, 1], [2, 3]] as const) {
          sum += tiger.paws[left]!.point.clone().sub(tiger.paws[right]!.point).dot(side);
          count++;
        }
      }
      return sum / count;
    };
    const straight = width(0);
    expect(width(1.5)).toBeGreaterThan(straight + 0.08);
    expect(width(-1.5)).toBeGreaterThan(straight + 0.08);
  });
});
