/**
 * A controlled scene for checking where the tiger's paws and trunk really are: the same obstacles as in the browser, a
 * scripted input, and per tick the distance of every part to the nearest surface.
 */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { createObstacleCourse, type Block } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { TIGER } from '../shared/skeleton/tiger';
import { createLocomotion } from '../core/skeleton/locomotion';
import { buildSkeleton } from '../core/skeleton/skeleton';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { GRAVITY } from '../shared/constants';
import type { SegmentPose } from '../shared/skeleton/segment-types';

export const TICK = 1 / 60;
/** a standing paw further than this from any surface is in the air, meters */
const IN_AIR = 0.08;
/** a joint further than this inside a collider or under the floor is stuck in it, meters */
const SUNK = 0.05;

const segments = buildSkeleton(TIGER);
const indexOf = (id: string) => segments.findIndex((s) => s.id === id);
const TRUNK = ['pelvis', 'lowerBack', 'chest'].map(indexOf);

export interface Stage {
  from: readonly [x: number, z: number];
  /** seconds walking toward `toward`, then seconds standing */
  toward: readonly [x: number, z: number];
  walk: number;
  rest: number;
  isSprinting?: boolean;
}

export interface Sample {
  time: number;
  center: Vector3;
  up: Vector3;
  isAirborne: boolean;
  /** of each paw: gap between its underside and the nearest surface, and whether it is swinging */
  paws: { gap: number; isSwinging: boolean }[];
  /** nearest any trunk joint is to a surface */
  belly: number;
  /** deepest any joint is inside something */
  sunk: { depth: number; part: string };
  /** deepest the surface of head or neck is inside something */
  head: number;
  poses: SegmentPose[];
  spine: [front: number, rear: number];
}

export async function createBench(blocks: readonly Block[]) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, blocks);
  world.step();

  /** distance to the nearest surface, negative inside */
  const distance = (point: Vector3): number => {
    const hit = world.projectPoint(point, false)!;
    const gap = point.distanceTo(new Vector3().copy(hit.point));
    return hit.isInside ? -gap : gap;
  };

  return ({ from, toward, walk, rest, isSprinting }: Stage): Sample[] => {
    const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments, position: new Vector3(from[0], 0, from[1]) });
    const length = Math.hypot(...toward) || 1;
    const samples: Sample[] = [];
    for (let tick = 0; tick < (walk + rest) / TICK; tick++) {
      const go = tick < walk / TICK ? 1 / length : 0;
      tiger.update(TICK, { x: toward[0] * go, z: toward[1] * go, isSprinting });
      const poses = tiger.pose();
      const sunk = { depth: 0, part: '' };
      poses.forEach((pose, i) => {
        const depth = -distance(pose.end);
        if (depth > sunk.depth) Object.assign(sunk, { depth, part: segments[i]!.id });
      });
      let head = 0;
      poses.forEach((pose, i) => {
        const { part, thickness } = segments[i]!.definition;
        if (part !== 'head' && part !== 'neck') return;
        head = Math.max(head, thickness[1] - distance(pose.end), thickness[0] - distance(pose.start.clone().lerp(pose.end, 0.5)));
      });
      samples.push({
        head,
        time: tick * TICK,
        center: tiger.center.clone(),
        up: tiger.up.clone(),
        isAirborne: tiger.isAirborne,
        paws: tiger.paws.map((paw) => ({
          gap: distance(poses[paw.chain.toes]!.start) - segments[paw.chain.toes]!.definition.thickness[0],
          isSwinging: paw.isSwinging,
        })),
        belly: Math.min(...TRUNK.map((i) => distance(poses[i]!.start))),
        sunk,
        poses,
        spine: [...tiger.spine],
      });
    }
    return samples;
  };
}

/** the figures of a run: shares of its ticks on a surface */
export function summarize(samples: readonly Sample[]) {
  const held = samples.filter((s) => !s.isAirborne);
  const share = (test: (s: Sample) => boolean) => held.filter(test).length / Math.max(1, held.length);
  const floating = (s: Sample) => s.paws.filter((p) => !p.isSwinging && p.gap > IN_AIR).length;
  const last = samples.at(-1)!;
  const worst = samples.reduce((a, b) => (b.sunk.depth > a.sunk.depth ? b : a));
  return {
    /** some standing paw in the air */
    pawInAir: share((s) => floating(s) > 0),
    /** no paw touching anything */
    allInAir: share((s) => s.paws.every((p) => p.gap > IN_AIR)),
    stuck: share((s) => s.sunk.depth > SUNK),
    worstSunk: `${worst.sunk.part} ${worst.sunk.depth.toFixed(2)}`,
    endGaps: last.paws.map((p) => p.gap.toFixed(2)).join(' '),
    endAt: last.center.toArray().map((v) => v.toFixed(1)).join(','),
    endUp: last.up.toArray().map((v) => v.toFixed(1)).join(','),
  };
}
