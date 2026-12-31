import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ANIMAL_KINDS } from '../../app/animal-kinds';
import { createTestFloor } from '../../world/test-floor';
import { layOnBack } from './on-back';
import { createSkeletonRagdoll } from './skeleton-ragdoll';
import { createTestWalker, HUMAN_ON_ALL_FOURS, TEST_ANIMALS } from '../../bench/test-animals';
import { WORLD_UP } from '../math';


beforeAll(async () => {
  await RAPIER.init();
});

describe.each(TEST_ANIMALS)('%s laid on its back', (name) => {
  it('lies on its back and stays there', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const { walker, segments } = createTestWalker(name, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 1,
    });
    const standing = walker.pose();
    const poses = layOnBack(segments, standing, walker.heading, 0);
    const chest = segments.findIndex((s) => s.id === 'chest');
    // where its back points: up while it stands level, or behind it while it stands upright
    const spine = standing[chest]!.end.clone().sub(standing[segments.findIndex((s) => s.id === 'pelvis')]!.start).normalize();
    const back = spine.y > 0.5 ? new Vector3(-Math.sin(1), 0, -Math.cos(1)) : WORLD_UP.clone();
    back.applyQuaternion(standing[chest]!.orientation.clone().invert());
    const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, scale: ANIMAL_KINDS[name === HUMAN_ON_ALL_FOURS ? 'humanoid' : name].scale, poses, before: poses, dt: 1 / 60 });
    for (let i = 0; i < 300; i++) ragdoll.update(1 / 60);
    const lying = ragdoll.pose();
    expect(back.clone().applyQuaternion(lying[chest]!.orientation).y).toBeLessThan(-0.5);
    ragdoll.dispose();
  });
});
