import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../../shared/skeleton/chimpanzee-motion';
import { TIGER } from '../../shared/skeleton/tiger';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';
import { createGecko } from './gecko-walker';
import { createLocomotion } from './locomotion';
import { createQuadrupedRise, lieOnBelly } from './quadruped-rise';
import { findStand } from './stand';
import { buildSkeleton, type Segment, type SegmentPose } from './skeleton';
import { createSkeletonRagdoll } from './skeleton-ragdoll';

const FRAME = 1 / 60;

interface Walker {
  segments: readonly Segment[];
  update(dt: number, input: { x: number; z: number }): void;
  pose(): SegmentPose[];
}

const walkerOf = (definition: typeof TIGER, animal: typeof TIGER_MOTION) => (world: RAPIER.World, position: Vector3, heading = 0): Walker => {
  const segments = buildSkeleton(definition);
  return { segments, ...createLocomotion({ rapier: RAPIER, world, definition, animal, segments, position, heading }) };
};

const ANIMALS = {
  tiger: { create: walkerOf(TIGER, TIGER_MOTION), size: 1 },
  chimpanzee: { create: walkerOf(CHIMPANZEE, CHIMPANZEE_MOTION), size: 1 },
  gecko: { create: (world: RAPIER.World, at: Vector3, heading = 0): Walker => createGecko(RAPIER, world, at, undefined, heading), size: 0.1 },
};

const worstOf = (a: readonly SegmentPose[], b: readonly SegmentPose[]) => Math.max(...a.map((pose, i) => pose.start.distanceTo(b[i]!.start)));

describe.each(Object.entries(ANIMALS))('%s getting up', (_, { create, size }) => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('goes from how it lies to standing, joined, above the floor and without a jump', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const walker = create(world, new Vector3(), 1);
    for (let i = 0; i < 60; i++) walker.update(FRAME, { x: 1, z: 0 });
    const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments: walker.segments, poses: walker.pose(), scale: size });
    for (let i = 0; i < 300; i++) ragdoll.update(FRAME);
    const lying = ragdoll.pose();
    ragdoll.dispose();
    const { position, heading } = findStand(walker.segments, lying);
    const standing = create(world, position, heading).pose();
    const rise = createQuadrupedRise({ segments: walker.segments, lying, standing, ground: 0, scale: size });

    const belly = lieOnBelly(walker.segments, standing, 0);
    let last = rise.update(0);
    expect(worstOf(last, lying)).toBeLessThan(0.02 * size);
    for (let i = 0; i < 300 && !rise.isDone; i++) {
      const next = rise.update(FRAME);
      expect(worstOf(next, last)).toBeLessThan(0.15 * Math.sqrt(size));
      next.forEach((pose, j) => {
        // lying, joints rest a little in the floor
        expect(pose.start.y).toBeGreaterThan(-0.04 * size);
        const { parent } = walker.segments[j]!;
        if (parent >= 0) {
          // no further from its parent than in one of the poses it blends
          const apart = (poses: readonly SegmentPose[]) => poses[j]!.start.distanceTo(poses[parent]!.start);
          expect(apart(next)).toBeLessThan(Math.max(apart(lying), apart(belly), apart(standing)) + 0.02 * size);
        }
      });
      last = next;
    }
    expect(rise.isDone).toBe(true);
    expect(worstOf(last, standing)).toBeLessThan(0.01 * size);
  });
});
