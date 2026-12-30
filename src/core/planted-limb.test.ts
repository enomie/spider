import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { TIGER } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { createCreature } from './creature';
import { createCreatureRagdoll, describeCreature } from './creature-ragdoll';
import { createWorld, FRAME } from './creature-ragdoll-bench';
import { WORLD_UP } from './math';
import { pinLimb } from './planted-limb';
import { measureTurn, type RagdollPose } from './ragdoll';
import type { LimbBody } from './limb';
import { toLimbBody } from './skeleton/limb-body';
import { createLocomotion } from './skeleton/locomotion';
import { buildSkeleton } from './skeleton/skeleton';
import { createSkeletonRagdoll } from './skeleton/skeleton-ragdoll';

/** ticks the trunk rises, and by how much of the longest limb in all */
const [TICKS, RISE] = [30, 0.2];

/** raises the trunk of a lying body with every foot pinned; the worst foot slip and joint turn of a tick */
function rise({ segments, limbs }: Pick<LimbBody, 'segments' | 'limbs'>, from: readonly RagdollPose[]) {
  const turns = from.map(({ orientation }, i) => {
    const above = segments[i]!.parent;
    return above < 0 ? orientation.clone() : from[above]!.orientation.clone().invert().multiply(orientation);
  });
  const places = from.map(({ start }, i) => {
    const above = segments[i]!.parent;
    return above < 0 ? start.clone() : start.clone().sub(from[above]!.start).applyQuaternion(from[above]!.orientation.clone().invert());
  });
  const world = from.map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() }));
  const compose = (i: number): void => {
    const above = segments[i]!.parent;
    const { start, end, orientation } = world[i]!;
    const length = from[i]!.start.distanceTo(from[i]!.end);
    if (above < 0) {
      orientation.copy(turns[i]!);
      start.copy(places[i]!);
    } else {
      orientation.copy(world[above]!.orientation).multiply(turns[i]!);
      start.copy(places[i]!).applyQuaternion(world[above]!.orientation).add(world[above]!.start);
    }
    end.copy(WORLD_UP).applyQuaternion(orientation).multiplyScalar(length).add(start);
  };
  segments.forEach((_, i) => compose(i));
  /** how far the lying joints are outside their ranges */
  const give = segments.map(({ frame, parent, joint }, i) => {
    if (parent < 0) return [0, 0, 0];
    const angles = measureTurn(frame.clone().invert().multiply(turns[i]!));
    const ranges = [joint.bend, joint.isHinge ? [0, 0] : joint.twist, joint.isHinge ? [0, 0] : joint.side];
    return angles.map((angle, k) => Math.max(0, ranges[k]![0]! - angle, angle - ranges[k]![1]!));
  });
  const feet = limbs.map((limb) => world[limb.segments.at(-1)!]!.end.clone());
  const step = (RISE * Math.max(...limbs.map((limb) => limb.length))) / TICKS;
  let slip = 0;
  let turn = 0;
  for (let tick = 0; tick < TICKS; tick++) {
    const before: Quaternion[] = turns.map((each) => each.clone());
    segments.forEach(({ parent }, i) => parent < 0 && (places[i]!.y += step));
    segments.forEach((_, i) => compose(i));
    limbs.forEach((limb, k) => {
      pinLimb(segments, limb.segments, feet[k]!, world, (i) => turns[i]!, compose, (i) => give[i]!);
      slip = Math.max(slip, world[limb.segments.at(-1)!]!.end.distanceTo(feet[k]!));
    });
    turns.forEach((each, i) => (turn = Math.max(turn, each.angleTo(before[i]!))));
  }
  return { slip, turn };
}

describe('a planted limb', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it.each(['wolf spider', 'tiger'])('of a lying %s holds its foot while the trunk rises', (name) => {
    const world = createWorld();
    let lying: ReturnType<typeof rise>;
    if (name === 'tiger') {
      const segments = buildSkeleton(TIGER);
      const stance = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments }).pose();
      const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, poses: stance });
      for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
      lying = rise(toLimbBody(segments, stance, 0), ragdoll.pose());
    } else {
      const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
      const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose: creature.pose });
      for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
      const { body, toPoses } = describeCreature(WOLF_SPIDER, creature.pose);
      lying = rise(body, toPoses(creature.pose));
    }
    expect(lying.slip).toBeLessThan(2e-3);
    expect(lying.turn).toBeLessThan(4 * FRAME);
  });
});
