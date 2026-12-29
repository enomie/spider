import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton, computePose, type SegmentPose } from './skeleton';
import { createSkeletonRagdoll } from './skeleton-ragdoll';
import { createUpright } from './upright';
import { findStand } from './stand';
import { createUprightRise } from './upright-rise';

const FRAME = 1 / 60;
const segments = buildSkeleton(HUMANOID);
const chest = segments.findIndex((s) => s.id === 'chest');
const skull = segments.findIndex((s) => s.id === 'skull');

describe('humanoid getting up', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it.each([['belly', 1], ['back', -1]] as const)('gets from its %s to standing without a jump', (_, sign) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    // tipped over, then left to fall flat
    const tipped = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), sign * 1.4);
    const poses = computePose(segments, {}, new Vector3(0, 0.6, 0), tipped);
    const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, poses });
    for (let i = 0; i < 300; i++) ragdoll.update(FRAME);
    const lying = ragdoll.pose();
    ragdoll.dispose();
    expect(Math.sign(-new Vector3(0, 0, 1).applyQuaternion(lying[chest]!.orientation).y)).toBe(sign);

    const { position, heading } = findStand(segments, lying);
    const standing = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: position.clone().setY(0), heading }).pose();
    const rise = createUprightRise({ segments, lying, standing, ground: 0 });
    let last: SegmentPose[] = rise.update(0);
    for (let i = 0; i < 600 && !rise.isDone; i++) {
      const next = rise.update(FRAME);
      expect(Math.max(...next.map((pose, j) => pose.start.distanceTo(last[j]!.start)))).toBeLessThan(0.15);
      expect(Math.min(...next.map((pose) => pose.start.y))).toBeGreaterThan(-0.05);
      last = next;
    }
    expect(rise.isDone).toBe(true);
    expect(Math.max(...last.map((pose, i) => pose.start.distanceTo(standing[i]!.start)))).toBeLessThan(0.01);
    expect(last[skull]!.start.y).toBeGreaterThan(1.3);
  });
});
