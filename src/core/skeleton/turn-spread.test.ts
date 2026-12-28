import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { TIGER } from '../../shared/skeleton/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';

describe('tiger in a curve', () => {
  it('sets its forepaws wide apart and its hind paws less so', async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments: buildSkeleton(TIGER), position: new Vector3(10, 0, 0) });
    const side = new Vector3();
    /** mean distance between the left and right fore and hind paws across the body, walking with the heading turning `rate` radians per second */
    let heading = 0;
    const width = (rate: number): [number, number] => {
      const sum: [number, number] = [0, 0];
      let count = 0;
      for (let tick = 0; tick < 360; tick++) {
        heading += rate / 60;
        tiger.update(1 / 60, { x: Math.sin(heading), z: Math.cos(heading) });
        if (tick < 120) continue;
        side.set(Math.cos(tiger.heading), 0, -Math.sin(tiger.heading));
        for (const [pair, [left, right]] of ([[0, 1], [2, 3]] as const).entries()) {
          sum[pair as 0 | 1] += tiger.paws[left]!.point.clone().sub(tiger.paws[right]!.point).dot(side);
          count++;
        }
      }
      return [(2 * sum[0]) / count, (2 * sum[1]) / count];
    };
    const [fore, hind] = width(0);
    for (const rate of [1.5, -1.5]) {
      const [curvedFore, curvedHind] = width(rate);
      expect(curvedFore - fore).toBeGreaterThan(0.08);
      // the hind paws follow inside the curve: they stay narrow, without crossing
      expect(curvedHind).toBeGreaterThan(0.12);
      expect(curvedHind).toBeLessThan(hind + 0.02);
    }
  });

  it('keeps its hind paws narrow as it lands, also when steered aside', async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments: buildSkeleton(TIGER) });
    const step = (x: number) => tiger.update(1 / 60, { x, z: 0 });
    const hindWidth = (): number => {
      const side = new Vector3(Math.cos(tiger.heading), 0, -Math.sin(tiger.heading));
      return tiger.paws[2]!.point.clone().sub(tiger.paws[3]!.point).dot(side);
    };
    for (let i = 0; i < 30; i++) step(0);
    const standing = hindWidth();
    tiger.charge();
    for (let i = 0; i < 40; i++) step(0);
    tiger.release(new Vector3(0, 0, 2.5), new Vector3(0, 1, 0));
    while (tiger.isAirborne) step(1);
    let widest = 0;
    // until the hind paws are down
    for (let i = 0; i < 12; i++) {
      step(1);
      widest = Math.max(widest, hindWidth());
    }
    expect(widest - standing).toBeLessThan(0.05);
  });
});
