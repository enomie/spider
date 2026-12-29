import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature } from './creature';
import { createCreatureRagdoll, measureLegAngles, snapshotPose } from './creature-ragdoll';
import { WOLF_LIMBER } from './roll-over';
import { createStandUp, hasStoodUp } from './stand-up';

const FRAME = 1 / 60;

describe('standing up', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('gets a wolf spider from its belly onto its legs, without a jump', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    const stood = snapshotPose(creature.pose);
    const standing = measureLegAngles(WOLF_SPIDER, stood);
    const pose = snapshotPose(creature.pose);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose, limber: WOLF_LIMBER });
    for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
    const height = () => pose.bodyNodes[0]!.y / stood.bodyNodes[0]!.y;
    expect(height()).toBeLessThan(0.7);

    const stand = createStandUp(ragdoll, standing);
    let highest = 0;
    while (stand.update(FRAME)) {
      ragdoll.update(FRAME);
      highest = Math.max(highest, height());
    }
    expect(hasStoodUp(ragdoll, standing)).toBe(true);
    expect(height()).toBeGreaterThan(0.8);
    expect(highest).toBeLessThan(1.1);
    ragdoll.dispose();
  }, 60_000);
});
