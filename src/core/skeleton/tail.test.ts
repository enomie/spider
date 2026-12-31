import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { TIGER } from '../../shared/skeleton/tiger';
import { QUADRUPED_SPINE } from '../../shared/skeleton/quadruped-spine';
import { createLocomotion } from './locomotion';
import { buildSkeleton, computePose } from './skeleton';
import { createSpineChain } from './spine-chain';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';
import { createTestWorld } from '../../world/test-world';
import { WORLD_UP } from '../math';
import type { SegmentPose } from '../../shared/skeleton/segment-types';

const segments = buildSkeleton(TIGER);
const at = (id: string) => segments.findIndex((s) => s.id === id);
const DT = 1 / 60;
let world: RAPIER.World;

beforeAll(async () => {
  world = await createTestWorld(RAPIER);
});

/** where the tail points seen from above, from its root to its tip or along its first segment, radians */
const yaw = (poses: SegmentPose[], to: string) => {
  const way = poses[at(to)]!.end.clone().sub(poses[at('tail1')]!.start);
  return Math.atan2(way.x, -way.z);
};
const chainOf = () => createSpineChain(segments, new Set(['tail']), world, QUADRUPED_SPINE);
const posedAt = (turn = 0) => computePose(segments, {}, new Vector3(0, 3, 0), new Quaternion().setFromAxisAngle(WORLD_UP, turn));

describe('tiger tail', () => {
  it('follows a turn late, root first, and swings past', () => {
    const chain = chainOf();
    chain.update(posedAt(), DT, WORLD_UP);
    const start = chain.update(posedAt(), DT, WORLD_UP);
    const turn = 0.6;
    const run = Array.from({ length: 90 }, () => chain.update(posedAt(turn), DT, WORLD_UP));
    const share = (tick: number, to: string) => Math.abs((yaw(run[tick]!, to) - yaw(start, to)) / turn);
    expect(share(3, 'tail8')).toBeLessThan(0.5);
    expect(share(3, 'tail1')).toBeGreaterThan(share(3, 'tail8'));
    expect(Math.max(...run.map((_, i) => share(i, 'tail8')))).toBeGreaterThan(1.05);
    expect(share(89, 'tail8')).toBeCloseTo(1, 1);
  });

  it('hangs a little under its own weight', () => {
    const chain = chainOf();
    let poses = posedAt();
    for (let i = 0; i < 180; i++) poses = chain.update(posedAt(), DT, WORLD_UP);
    expect(poses[at('tail8')]!.end.y).toBeLessThan(posedAt()[at('tail8')]!.end.y - 0.03);
  });

  it('stays alive while the tiger stands', () => {
    const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments });
    const tips: Vector3[] = [];
    const hips: Vector3[] = [];
    for (let i = 0; i < 900; i++) {
      tiger.update(DT, { x: 0, z: 0 });
      const poses = tiger.pose();
      if (i < 180) continue;
      tips.push(poses[at('tail8')]!.end.clone());
      hips.push(poses[at('pelvis')]!.start.clone());
    }
    const travel = (points: Vector3[]) => Math.max(...points.map((p) => p.distanceTo(points[0]!)));
    expect(travel(tips)).toBeGreaterThan(0.08);
    expect(travel(hips)).toBeLessThan(0.02);
    // now and then, not all the time at the same pace
    const speeds = tips.slice(1).map((p, i) => p.distanceTo(tips[i]!)).sort((a, b) => a - b);
    expect(speeds.at(-1)!).toBeGreaterThan(speeds[Math.floor(speeds.length / 2)]! * 2.5);
  });
});
