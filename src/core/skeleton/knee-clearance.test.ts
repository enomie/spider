import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse } from '../../world/obstacle-course';
import { COURSE_FLOOR, STATIONS } from '../../world/test-course';
import { createPenetration } from '../penetration';
import { createSkeletonVolume } from './skeleton-volume';
import { createTestWalker } from '../../bench/test-animals';

describe('legs on a ramp turning upright', () => {
  const station = STATIONS.find((each) => each.id === 'curve')!;
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createObstacleCourse(RAPIER, world, () => 0, [COURSE_FLOOR, ...station.blocks]);
    world.step();
  });

  // its hips come too close to the ramp: the way of the body has to make room, no swivel of a knee can
  it.todo('keeps thighs and shins out of it: tiger');

  it.each(['chimpanzee', 'humanoid:all-fours'] as const)('keeps thighs and shins out of it: %s', (animal) => {
    const { walker, segments } = createTestWalker(animal, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(station.x, 0, 0), heading: 0,
    });
    const volume = createSkeletonVolume(segments);
    const penetration = createPenetration(RAPIER, world);
    let worst = 0;
    for (let i = 0; i < 9 * 60; i++) {
      walker.update(1 / 60, { x: 0, z: 1 });
      volume.update(walker.pose());
      worst = Math.max(worst, penetration.deepest(volume.parts.filter((part) => /^(thigh|shank)/.test(part.name))).depth);
    }
    expect(worst).toBeLessThan(0.03);
  });
});
