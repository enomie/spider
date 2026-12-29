import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS } from '../shared/presets';
import { createCreature } from './creature';
import { createCreatureRagdoll, findCreatureStand, snapshotPose } from './creature-ragdoll';
import { createWorld, DEGREES, FRAME, points, slowness } from './creature-ragdoll-bench';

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

  it('gets up where it faces from lying on a side, all of its body at once', () => {
    const world = createWorld();
    const creature = createCreature({ rapier: RAPIER, world, definition });
    const tilted = snapshotPose(creature.pose);
    const middle = tilted.bodyNodes[0]!.clone();
    // on its side, the back still a little up
    const over = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 80 * DEGREES);
    const turn = (p: Vector3) => p.sub(middle).applyQuaternion(over).add(middle).setY(p.y + definition.stanceHeight);
    for (const p of [...tilted.bodyNodes, ...tilted.legs.flatMap((l) => l.points), ...tilted.appendages.flatMap((a) => a.points)]) turn(p);
    for (const q of [...tilted.bodyOrientations, tilted.orientation]) q.premultiply(over);
    expect(findCreatureStand(tilted).heading).toBeCloseTo(0, 2);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose: tilted });
    const getUp = ragdoll.takeLying();
    ragdoll.dispose();

    const fresh = createCreature({ rapier: RAPIER, world, definition });
    const up = () => fresh.pose.bodyOrientations.map((q) => new Vector3(0, 1, 0).applyQuaternion(q).y);
    const standing = up();
    const rise = getUp(fresh.pose, 0);
    const lying = up();
    for (let i = 0; i < 900 * slowness(definition.scale) && !rise.isDone; i++) {
      rise.update(FRAME);
      // how far each node has turned from how it lay to how it stands
      const shares = up().map((y, node) => (y - lying[node]!) / (standing[node]! - lying[node]!));
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThan(0.1);
    }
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
