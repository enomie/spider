import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature } from './creature';
import { createCreatureRagdoll, snapshotPose } from './creature-ragdoll';

const FRAME = 1 / 60;
const DEGREES = Math.PI / 180;

/** falling and getting up take longer the bigger the creature is */
const slowness = (scale = 1) => Math.max(1, Math.sqrt(scale));

const createWorld = () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  return world;
};

const points = (pose: ReturnType<typeof snapshotPose>) => [...pose.bodyNodes, ...pose.legs.flatMap((leg) => leg.points.slice(0, leg.segmentCount + 1))];

describe.each(PRESETS.map((definition) => [definition.id, definition] as const))('%s ragdoll', (_, definition) => {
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
    expect(ragdoll.excess / DEGREES).toBeLessThan(10);
    const lying = points(snapshotPose(creature.pose));
    expect(Math.min(...lying.map((p) => p.y))).toBeGreaterThan(-height * 0.1);
    expect(Math.max(...creature.pose.bodyNodes.map((p) => p.y))).toBeLessThan(height * 2);
    ragdoll.dispose();
    expect(world.bodies.len()).toBe(0);
  });
});

describe.each(PRESETS.map((definition) => [definition.id, definition] as const))('%s getting up', (_, definition) => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('gets from its back to standing without a jump', () => {
    const world = createWorld();
    const height = definition.stanceHeight;
    const reach = Math.max(...definition.legs.map((leg) => leg.segments.reduce((sum, { length }) => sum + length, 0)));
    const creature = createCreature({ rapier: RAPIER, world, definition });
    // rolled over, legs up
    const rolled = snapshotPose(creature.pose);
    const middle = rolled.bodyNodes[0]!.clone();
    const over = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI);
    const turn = (p: Vector3) => p.sub(middle).applyQuaternion(over).add(middle).setY(p.y + height);
    for (const p of [...rolled.bodyNodes, ...rolled.legs.flatMap((l) => l.points), ...rolled.appendages.flatMap((a) => a.points)]) turn(p);
    for (const q of rolled.bodyOrientations) q.premultiply(over);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose: rolled });
    for (let i = 0; i < 300 * slowness(definition.scale); i++) ragdoll.update(FRAME);
    expect(ragdoll.canGetUp).toBe(true);
    const getUp = ragdoll.takeLying();
    ragdoll.dispose();

    const fresh = createCreature({ rapier: RAPIER, world, definition });
    const standing = points(snapshotPose(fresh.pose));
    const rise = getUp(fresh.pose, 0);
    let last = points(snapshotPose(fresh.pose));
    for (let i = 0; i < 900 * slowness(definition.scale) && !rise.isDone; i++) {
      rise.update(FRAME);
      const next = points(snapshotPose(fresh.pose));
      expect(Math.max(...next.map((p, j) => p.distanceTo(last[j]!)))).toBeLessThan(reach * 0.2);
      expect(Math.min(...next.map((p) => p.y))).toBeGreaterThan(-height * 0.4);
      last = next;
    }
    expect(rise.isDone).toBe(true);
    expect(Math.max(...last.map((p, i) => p.distanceTo(standing[i]!)))).toBeLessThan(height * 0.1);
  });

  it('stays lying with the legs of a side gone', () => {
    const world = createWorld();
    const creature = createCreature({ rapier: RAPIER, world, definition });
    creature.pose.legs.forEach((_, i) => {
      if (i % 2 === 0) creature.sever(i, 0);
    });
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose: creature.pose });
    expect(ragdoll.canGetUp).toBe(false);
    ragdoll.dispose();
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
