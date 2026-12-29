import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { TIGER } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { createCreature } from './creature';
import { createCreatureRagdoll, describeCreature, snapshotPose } from './creature-ragdoll';
import { createWorld, FRAME } from './creature-ragdoll-bench';
import { createGetUp } from './get-up';
import { toLimbBody } from './skeleton/limb-body';
import { createLocomotion } from './skeleton/locomotion';
import { buildSkeleton } from './skeleton/skeleton';
import { createSkeletonRagdoll } from './skeleton/skeleton-ragdoll';
import { createSurface } from './surface';

describe('getting up from the belly', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('hands a wolf spider over at once, and its movement raises it on its feet', () => {
    const world = createWorld();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    const standing = creature.pose.bodyNodes[0]!.y;
    const stance = snapshotPose(creature.pose);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose: creature.pose });
    for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
    const { body, toPoses } = describeCreature(WOLF_SPIDER, creature.pose);
    const surface = createSurface(RAPIER, world);
    const gettingUp = createGetUp({ body, muscles: ragdoll.muscles, standing: toPoses(stance), groundBelow: (p, d) => surface.groundBelow(p, d), high: 0 });
    for (let i = 0; i < 60 && !gettingUp.isStanding; i++) {
      gettingUp.update(FRAME);
      ragdoll.update(FRAME);
    }
    expect(gettingUp.isStanding).toBe(true);
    ragdoll.dispose();
    creature.takeOver(creature.pose);
    for (let i = 0; i < 90; i++) creature.update(FRAME);
    expect(creature.pose.bodyNodes[0]!.y).toBeCloseTo(standing, 2);
  });

  it('pushes a tiger up by its muscles', () => {
    const world = createWorld();
    const segments = buildSkeleton(TIGER);
    const stance = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments }).pose();
    const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, poses: stance });
    for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
    const surface = createSurface(RAPIER, world);
    const gettingUp = createGetUp({
      body: toLimbBody(segments, stance, 0), muscles: ragdoll, standing: stance,
      groundBelow: (p, d) => surface.groundBelow(p, d), high: 0.9,
    });
    for (let i = 0; i < 300 && !gettingUp.isStanding; i++) {
      gettingUp.update(FRAME);
      ragdoll.update(FRAME);
    }
    expect(gettingUp.isStanding).toBe(true);
    ragdoll.dispose();
  });
});
