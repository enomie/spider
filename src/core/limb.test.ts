import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createWalker } from '../app/animal-walkers';
import { ANIMAL_NAMES, type AnimalName } from '../app/animals';
import { PRESETS } from '../shared/presets';
import type { CreatureDefinition } from '../shared/creature-definition';
import { createTestFloor } from '../world/test-floor';
import { createCreature } from './creature';
import { createCreatureRagdoll, snapshotPose } from './creature-ragdoll';
import { isFrontPair, type Limb, type LimbBody } from './limb';
import type { RagdollPose } from './ragdoll';
import { reach, turnedPoses } from './reach';
import { toLimbBody } from './skeleton/limb-body';
import { createSkeletonRagdoll } from './skeleton/skeleton-ragdoll';

beforeAll(async () => {
  await RAPIER.init();
});

const createWorld = () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  return world;
};

const ofCreature = (definition: CreatureDefinition) => {
  const world = createWorld();
  const creature = createCreature({ rapier: RAPIER, world, definition });
  const alive = creature.body;
  const pose = snapshotPose(creature.pose);
  const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose });
  return { alive, body: ragdoll.body, poses: ragdoll.muscles.pose() };
};

const ofSkeleton = (name: AnimalName) => {
  const world = createWorld();
  const { walker, segments } = createWalker(name, {
    rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0,
  });
  const standing = walker.pose();
  const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, poses: standing });
  return { body: toLimbBody(segments, standing, 0), poses: ragdoll.pose() };
};

/** where the end of a limb is with its joints at `angles` */
const endOf = (body: LimbBody, poses: readonly RagdollPose[], limb: Limb, angles: ReadonlyMap<number, readonly number[]>) =>
  turnedPoses(body.segments, poses, limb.segments, angles).at(-1)!.end;

/** angles a share of the way from how it lies to one end of each joint range */
const within = (body: LimbBody, limb: Limb, at: ReadonlyMap<number, readonly number[]>, share: number) =>
  new Map(limb.segments.map((index) => {
    const { bend, twist, side, isHinge } = body.segments[index]!.joint;
    const ranges = isHinge ? [bend, [0, 0]] : [bend, twist, side];
    return [index, [0, 1, 2].map((k) => {
      const [min, max] = ranges[k] ?? [0, 0];
      const from = at.get(index)![k]!;
      return from + ((share > 0 ? max : min) - from) * Math.abs(share);
    })] as const;
  }));

const checkReach = ({ body, poses }: { body: LimbBody; poses: readonly RagdollPose[] }) => {
  for (const limb of body.limbs) {
    const now = endOf(body, poses, limb, new Map());
    // the angles it has now, clamped to the ranges
    const rest = reach(body.segments, poses, limb.segments, now);
    for (const share of [0.2, -0.2]) {
      const target = endOf(body, poses, limb, within(body, limb, rest, share));
      const angles = reach(body.segments, poses, limb.segments, target);
      const miss = endOf(body, poses, limb, angles).distanceTo(target);
      expect(miss).toBeLessThan(Math.max(limb.length * 0.05, target.distanceTo(now) * 0.25));
      for (const index of limb.segments) {
        const { bend, twist, side, isHinge } = body.segments[index]!.joint;
        const ranges = isHinge ? [bend, [0, 0], [0, 0]] : [bend, twist, side];
        angles.get(index)!.forEach((angle, k) => {
          expect(angle).toBeGreaterThanOrEqual(ranges[k]![0]! - 1e-9);
          expect(angle).toBeLessThanOrEqual(ranges[k]![1]! + 1e-9);
        });
      }
    }
  }
};

const checkDescription = ({ segments, limbs, trunk, facing }: LimbBody) => {
  for (const limb of limbs) {
    expect(limb.mount).toBe(segments[limb.segments[0]!]!.parent);
    expect(limb.length).toBeCloseTo(limb.segments.reduce((sum, i) => sum + segments[i]!.length, 0), 9);
    limb.segments.slice(1).forEach((index, i) => expect(segments[index]!.parent).toBe(limb.segments[i]));
    expect(limb.segments.some((index) => trunk.includes(index))).toBe(false);
  }
  expect(trunk.length).toBeGreaterThan(0);
  expect(facing).toBeInstanceOf(Quaternion);
};

describe('front and hind limbs', () => {
  it.each([[2, 2], [3, 4], [4, 4], [15, 16]])('of %i leg pairs, %i legs are front ones', (pairs, front) => {
    const legs = Array.from({ length: pairs * 2 }, (_, leg) => isFrontPair(Math.floor(leg / 2), pairs));
    expect(legs.filter(Boolean)).toHaveLength(front);
    // from the head back: no front leg behind a hind one
    expect(legs.indexOf(false)).toBe(front);
  });
});

describe.each(PRESETS.map((definition) => [definition.id, definition] as const))('%s body', (_, definition) => {
  it('has all its legs as limbs, front and hind, left and right', () => {
    const { alive, body } = ofCreature(definition);
    // the same description while alive as once limp
    expect(alive.limbs).toEqual(body.limbs);
    expect(alive.trunk).toEqual(body.trunk);
    const pairs = definition.legs.length;
    expect(body.limbs).toHaveLength(pairs * 2);
    expect(body.limbs.filter((limb) => limb.isFront)).toHaveLength(Math.ceil(pairs / 2) * 2);
    expect(body.limbs.filter((limb) => limb.side === 1)).toHaveLength(pairs);
    expect(body.trunk).toHaveLength(definition.body.length);
    checkDescription(body);
  });

  it('brings the end of every limb to where it can be', () => {
    checkReach(ofCreature(definition));
  });
});

describe.each(ANIMAL_NAMES)('%s body', (name) => {
  it('has two front and two hind limbs, left and right', () => {
    const { body } = ofSkeleton(name);
    expect(body.limbs).toHaveLength(4);
    expect(body.limbs.filter((limb) => limb.isFront)).toHaveLength(2);
    expect(body.limbs.filter((limb) => limb.isFront && limb.side === 1)).toHaveLength(1);
    expect(body.limbs.filter((limb) => !limb.isFront && limb.side === 1)).toHaveLength(1);
    checkDescription(body);
  });

  it('brings the end of every limb to where it can be', () => {
    checkReach(ofSkeleton(name));
  });
});
