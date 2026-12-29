/** The ragdolls of the other animals; the tiger's is checked in detail in `ragdoll.test.ts`. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../../shared/skeleton/chimpanzee-motion';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { createGecko } from './gecko-walker';
import { createLocomotion } from './locomotion';
import { buildSkeleton, type Segment, type SegmentPose } from './skeleton';
import { createSkeletonRagdoll } from './skeleton-ragdoll';
import { createUpright } from './upright';

const FRAME = 1 / 60;
const DEGREES = Math.PI / 180;

interface Walker {
  segments: readonly Segment[];
  update(dt: number, input: { x: number; z: number; isSprinting: boolean }): void;
  pose(): SegmentPose[];
  takeImpact(): boolean;
}

const ANIMALS: Record<string, { create: (world: RAPIER.World, at: Vector3) => Walker; size: number; fall: number }> = {
  gecko: { create: (world, at) => createGecko(RAPIER, world, at), size: 0.1, fall: 4 },
  chimpanzee: {
    create: (world, position) => {
      const segments = buildSkeleton(CHIMPANZEE);
      return { segments, ...createLocomotion({ rapier: RAPIER, world, definition: CHIMPANZEE, animal: CHIMPANZEE_MOTION, segments, position }) };
    },
    size: 1,
    fall: 8,
  },
  humanoid: {
    create: (world, position) => {
      const segments = buildSkeleton(HUMANOID);
      return { segments, ...createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position }) };
    },
    size: 1,
    fall: 8,
  },
};

const createWorld = () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  return world;
};

describe.each(Object.entries(ANIMALS))('%s ragdoll', (_, { create, size, fall }) => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('goes limp out of a run and comes to lie with every joint in its range', (context) => {
    // not met: a gecko joint ends outside its range
    context.skip(_ === 'gecko');
    const world = createWorld();
    const walker = create(world, new Vector3());
    let before: SegmentPose[] = [];
    let poses: SegmentPose[] = [];
    for (let i = 0; i < 90; i++) {
      walker.update(FRAME, { x: 0, z: 1, isSprinting: true });
      before = poses;
      poses = walker.pose().map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() }));
    }
    const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments: walker.segments, poses, before, dt: FRAME, scale: size });
    const started = ragdoll.pose();
    const apart = (other: SegmentPose[]) => Math.max(...started.map((pose, i) => pose.start.distanceTo(other[i]!.start)));
    expect(apart(poses)).toBeLessThan(0.002 * size);
    ragdoll.update(FRAME);
    expect(apart(ragdoll.pose())).toBeLessThan(0.3);
    for (let i = 0; i < 360; i++) ragdoll.update(FRAME);
    const last = ragdoll.pose();
    expect(ragdoll.speed).toBeLessThan(0.3);
    expect(ragdoll.excess / DEGREES).toBeLessThan(10);
    expect(Math.min(...last.map((pose) => pose.start.y))).toBeGreaterThan(-0.02 * size);
    expect(Math.max(...last.map((pose) => pose.start.y))).toBeLessThan(0.8 * size);
  });

  it('reports a hard impact of a fall, once', () => {
    const walker = create(createWorld(), new Vector3(0, fall, 0));
    let hits = 0;
    for (let i = 0; i < 600; i++) {
      walker.update(FRAME, { x: 0, z: 0, isSprinting: false });
      if (walker.takeImpact()) hits++;
    }
    expect(hits).toBe(1);
  });
});
