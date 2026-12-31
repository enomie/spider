import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { TIGER } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { createCreature } from './creature';
import { createCreatureRagdoll } from './creature-ragdoll';
import { createWorld, FRAME } from '../bench/creature-ragdoll-bench';
import { createLocomotion } from './skeleton/locomotion';
import { buildSkeleton } from './skeleton/skeleton';
import { createSkeletonRagdoll } from './skeleton/skeleton-ragdoll';

const FORWARD = { x: 0, z: 1 };
/** ticks given to start, and ticks walked */
const [START, WALK] = [20, 120];
/** least share of a fresh one's travel it has to keep up with */
const KEEP = 0.7;

/** horizontal travel after `START` and after `WALK` ticks of `advance` */
function travel(advance: () => Vector3): [number, number] {
  const from = advance().clone();
  const far = (): number => {
    const at = advance();
    return Math.hypot(at.x - from.x, at.z - from.z);
  };
  let early = 0;
  for (let i = 1; i < START; i++) early = far();
  let late = early;
  for (let i = START; i < WALK; i++) late = far();
  return [early, late];
}

describe('walking off from lying on the belly', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('a wolf spider walks at once and does not fall behind', () => {
    const fresh = createCreature({ rapier: RAPIER, world: createWorld(), definition: WOLF_SPIDER });
    const [early, late] = travel(() => (fresh.update(FRAME, FORWARD), fresh.pose.bodyNodes[0]!));
    const world = createWorld();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose: creature.pose });
    for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
    ragdoll.dispose();
    creature.takeOver(creature.pose);
    const own = travel(() => (creature.update(FRAME, FORWARD), creature.pose.bodyNodes[0]!));
    expect(own[0]).toBeGreaterThan(early * KEEP);
    expect(own[1]).toBeGreaterThan(late * KEEP);
  });

  it('a tiger walks at once and does not fall behind', () => {
    const build = (world: ReturnType<typeof createWorld>) =>
      createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments: buildSkeleton(TIGER) });
    const segments = buildSkeleton(TIGER);
    const root = segments.findIndex((segment) => segment.parent < 0);
    const fresh = build(createWorld());
    const [early, late] = travel(() => (fresh.update(FRAME, FORWARD), fresh.pose()[root]!.start));
    const world = createWorld();
    const walker = build(world);
    const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, poses: walker.pose() });
    for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
    const lying = ragdoll.pose();
    ragdoll.dispose();
    walker.takeOver(lying);
    const own = travel(() => (walker.update(FRAME, FORWARD), walker.pose()[root]!.start));
    expect(own[0]).toBeGreaterThan(early * KEEP);
    expect(own[1]).toBeGreaterThan(late * KEEP);
  });
});
