import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';

describe('switching between two legs and all fours', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  const create = (animal: 'gecko' | 'tiger' | 'chimpanzee' | 'humanoid') =>
    createTestWalker(animal, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const)('turns over and back again: %s', (animal) => {
    const { walker } = create(animal);
    const run = () => {
      for (let i = 0; i < 180; i++) {
        walker.update(1 / 60, { x: 0, z: 0 });
        walker.pose();
      }
      return walker.upright!;
    };
    const start = run();
    expect(walker.toggleUpright!()).toBe(true);
    expect(Math.abs(run() - start)).toBeGreaterThan(0.5);
    expect(walker.toggleUpright!()).toBe(true);
    expect(Math.abs(run() - start)).toBeLessThan(0.05);
  });
});
