import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature } from './creature';
import { createCreatureRagdoll, measureLegAngles, snapshotPose } from './creature-ragdoll';
import { createGetUp } from './get-up';
import { WOLF_LIMBER } from './roll-over';

const FRAME = 1 / 60;

describe('getting up by its own strength', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('takes a wolf spider on its belly straight to standing', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    const standing = measureLegAngles(WOLF_SPIDER, creature.pose);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose: snapshotPose(creature.pose), limber: WOLF_LIMBER });
    for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
    const gettingUp = createGetUp(ragdoll, standing);
    let seconds = 0;
    for (; gettingUp.update(FRAME) && seconds < 10; seconds += FRAME) ragdoll.update(FRAME);
    expect(gettingUp.isStanding).toBe(true);
    expect(seconds).toBeLessThan(5);
    ragdoll.dispose();
  }, 60_000);
});
