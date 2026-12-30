import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { TIGER } from '../../shared/skeleton/tiger';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';
import { createTestFloor } from '../../world/test-floor';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';

const DT = 1 / 60;
const segments = buildSkeleton(TIGER);
let world: RAPIER.World;

beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

describe('floating origin', () => {
  it.each([
    // it gathers itself first, so it leaves the ground a while after the key is let go
    ['as it pushes off', 14],
    ['in the middle of a jump', 30],
  ])('carries a leap along %s', (_name, ticks) => {
    const [shifted, kept] = [0, 1].map(() => {
      const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments });
      tiger.charge();
      for (let i = 0; i < 40; i++) tiger.update(DT, { x: 0, z: 0 });
      tiger.release(new Vector3(0, 0, 3), new Vector3(0, 1, 0));
      for (let i = 0; i < ticks; i++) tiger.update(DT, { x: 0, z: 0 });
      return tiger;
    }) as [ReturnType<typeof createLocomotion>, ReturnType<typeof createLocomotion>];
    expect(kept.isAirborne).toBe(true);
    shifted.shift(2, 1);
    shifted.update(DT, { x: 0, z: 0 });
    kept.update(DT, { x: 0, z: 0 });
    expect(shifted.center.clone().add(new Vector3(2, 0, 1)).distanceTo(kept.center)).toBeLessThan(0.02);
  });
});
