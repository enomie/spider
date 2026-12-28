import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createObstacleCourse } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { TEST_OBSTACLES } from '../../world/test-obstacles';
import { TIGER } from '../../shared/skeleton/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';

describe('tiger without a hold', () => {
  it('comes down when the trunk it climbs is gone', async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    const floorColliders = world.colliders.len();
    createObstacleCourse(RAPIER, world, () => 0, TEST_OBSTACLES);
    world.step();
    const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments: buildSkeleton(TIGER), position: new Vector3(0, 0, 6) });
    // until it stands steeply on the trunk, still low enough for the floor to count as near
    for (let tick = 0; tick < 600 && !(tiger.up.y < 0.3 && tiger.center.y > 1.2); tick++) tiger.update(1 / 60, { x: 0, z: 1 });
    expect(tiger.up.y).toBeLessThan(0.3);
    const gone: RAPIER.Collider[] = [];
    world.forEachCollider((collider) => gone.push(collider));
    for (const collider of gone.slice(floorColliders)) world.removeCollider(collider, false);
    world.step();
    for (let tick = 0; tick < 240; tick++) tiger.update(1 / 60, { x: 0, z: 0 });
    expect(tiger.center.y).toBeLessThan(1);
    expect(tiger.up.y).toBeGreaterThan(0.9);
  });
});
