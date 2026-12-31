import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS, WOLF_SPIDER } from '../shared/presets';
import { TIGER } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { createCreature } from './creature';
import { createCreatureRagdoll, describeCreature, snapshotPose } from './creature-ragdoll';
import { createWorld, FRAME } from '../bench/creature-ragdoll-bench';
import { createGetUp } from './get-up';
import { type Lying, measureCreature } from '../bench/get-up-bench';
import { toLimbBody } from './skeleton/limb-body';
import { createLocomotion } from './skeleton/locomotion';
import { buildSkeleton } from './skeleton/skeleton';
import { createSkeletonRagdoll } from './skeleton/skeleton-ragdoll';
import { createSurface } from './surface';

describe('getting up', () => {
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
    const gettingUp = createGetUp({ body, muscles: ragdoll.muscles, standing: toPoses(stance), groundBelow: (p, d) => surface.groundBelow(p, d) });
    for (let i = 0; i < 60 && !gettingUp.isStanding; i++) {
      gettingUp.update(FRAME);
      ragdoll.update(FRAME);
    }
    expect(gettingUp.isStanding).toBe(true);
    ragdoll.dispose();
    const lying = snapshotPose(creature.pose);
    creature.takeOver(creature.pose);
    // the first pose of the movement is the one it lay in
    for (const [i, { points }] of creature.pose.legs.entries()) {
      for (const [j, point] of points.entries()) expect(point.distanceTo(lying.legs[i]!.points[j]!)).toBeLessThan(1e-3);
    }
    expect(creature.pose.bodyNodes[0]!.distanceTo(lying.bodyNodes[0]!)).toBeLessThan(1e-3);
    // stepping and rising takes a moment
    for (let i = 0; i < 150; i++) creature.update(FRAME);
    expect(creature.pose.bodyNodes[0]!.y).toBeCloseTo(standing, 2);
  });

  it('hands a tiger lying on its belly over at once, without muscles', () => {
    const world = createWorld();
    const segments = buildSkeleton(TIGER);
    const stance = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments }).pose();
    const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, poses: stance });
    const surface = createSurface(RAPIER, world);
    const gettingUp = createGetUp({
      body: toLimbBody(segments, stance, 0), muscles: ragdoll, standing: stance,
      groundBelow: (p, d) => surface.groundBelow(p, d),
    });
    // still in the air above its belly, there is nothing to hand over
    expect(gettingUp.isStanding).toBe(false);
    // it sinks, and the moment its belly is on the ground it is handed over, the muscles never used
    for (let i = 0; i < 600 && !gettingUp.isStanding; i++) ragdoll.update(FRAME);
    expect(gettingUp.isStanding).toBe(true);
    ragdoll.dispose();
  });

  it('turns a wolf spider over from its back until the movement can take over', () => {
    const world = createWorld();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    const stance = snapshotPose(creature.pose);
    const { bodyNodes, bodyOrientations, legs, orientation } = creature.pose;
    const middle = bodyNodes[0]!.clone();
    const over = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1).applyQuaternion(orientation), Math.PI);
    for (const point of [...bodyNodes, ...legs.flatMap((leg) => leg.points)]) {
      point.sub(middle).applyQuaternion(over).add(middle).y += WOLF_SPIDER.stanceHeight;
    }
    for (const turned of bodyOrientations) turned.premultiply(over);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose: creature.pose });
    const { body, toPoses } = describeCreature(WOLF_SPIDER, creature.pose);
    const surface = createSurface(RAPIER, world);
    const gettingUp = createGetUp({ body, muscles: ragdoll.muscles, standing: toPoses(stance), groundBelow: (p, d) => surface.groundBelow(p, d) });
    expect(gettingUp.isStanding).toBe(false);
    for (let i = 0; i < 900 && !gettingUp.isStanding; i++) {
      gettingUp.update(FRAME);
      ragdoll.update(FRAME);
    }
    expect(gettingUp.isStanding).toBe(true);
    ragdoll.dispose();
  });

  const MET: readonly [id: string, lying: Lying][] = [
    ['harvestman', 'back'], ['metalSpider', 'back'], ['houseCentipede', 'side'], ['scifiWarrior', 'side'], ['scifiTanker', 'side'],
  ];
  it.each(MET)('turns %s belly down from its %s', (id, lying) => {
    expect(measureCreature(PRESETS.find((preset) => preset.id === id)!, lying).takeover).not.toBeNull();
  });

  // turning the rule does not manage yet, as measured on flat ground; unskip to check
  const NOT_MET: readonly [id: string, lying: Lying][] = [
    ['antWorker', 'back'], ['antWinged', 'back'], ['dragonfly', 'back'],
    ['cockchafer', 'back'], ['shoreCrab', 'back'], ['scifiWarrior', 'back'],
    ['scifiHarvestman', 'back'], ['scifiTanker', 'back'], ['scifiMantis', 'back'],
    ['dragonfly', 'side'], ['cockchafer', 'side'], ['scifiHarvestman', 'side'], ['scifiMantis', 'side'],
  ];
  for (const [id, lying] of NOT_MET) {
    it.skip(`not met: turns ${id} belly down from its ${lying}`, () => {
      expect(measureCreature(PRESETS.find((preset) => preset.id === id)!, lying).takeover).not.toBeNull();
    });
  }
});
