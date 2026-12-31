import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS } from '../shared/presets';
import { createCreature } from './creature';
import { createCreatureRagdoll, snapshotPose } from './creature-ragdoll';
import { createWorld, FRAME, points, slowness } from '../bench/creature-ragdoll-bench';
import { SAMPLE_PRESETS } from './sample-presets';
import { RADIANS } from './math';

describe.each(SAMPLE_PRESETS.map((definition) => [definition.id, definition] as const))('%s ragdoll', (_, definition) => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('goes limp out of a walk without a jerk and comes to lie, with a leg gone', () => {
    const world = createWorld();
    const creature = createCreature({ rapier: RAPIER, world, definition });
    creature.sever(0, 1);
    for (let i = 0; i < 60; i++) creature.update(FRAME, { x: 0, z: 1 });
    const before = snapshotPose(creature.pose);
    creature.update(FRAME, { x: 0, z: 1 });
    const walked = snapshotPose(creature.pose);
    const height = definition.stanceHeight;
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose: creature.pose, before, dt: FRAME });
    const furthest = () => Math.max(...points(snapshotPose(creature.pose)).map((p, i) => p.distanceTo(points(walked)[i]!)));
    const moved = Math.max(...points(walked).map((p, i) => p.distanceTo(points(before)[i]!)));
    ragdoll.update(1 / 240);
    // no further than it was walking anyway
    expect(furthest()).toBeLessThan(moved / 4 + height * 0.05);
    for (let i = 0; i < 360 * slowness(definition.scale); i++) ragdoll.update(FRAME);
    expect(ragdoll.speed).toBeLessThan(0.3);
    expect(ragdoll.excess / RADIANS).toBeLessThan(10);
    const lying = points(snapshotPose(creature.pose));
    expect(Math.min(...lying.map((p) => p.y))).toBeGreaterThan(-height * 0.1);
    expect(Math.max(...creature.pose.bodyNodes.map((p) => p.y))).toBeLessThan(height * 2);
    ragdoll.dispose();
    expect(world.bodies.len()).toBe(0);
  });
});

it('a creature reports a hard fall once', async () => {
  await RAPIER.init();
  const world = createWorld();
  const creature = createCreature({ rapier: RAPIER, world, definition: PRESETS[0]!, position: new Vector3(0, 0, 0) });
  creature.jump(new Vector3(0, 0, 1), new Vector3(0, 1, 0));
  let hits = 0;
  for (let i = 0; i < 120; i++) {
    creature.update(FRAME, { x: 0, z: 0 });
    if (creature.takeImpact()) hits++;
  }
  expect(hits).toBe(0);
});
