import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature } from './creature';
import { findCreatureStand, snapshotPose } from './creature-ragdoll';

describe.each(PRESETS.map((definition) => [definition.id, definition] as const))('%s standing up', (_, definition) => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('is built where it lies, not shifted along its body', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const lying = snapshotPose(createCreature({ rapier: RAPIER, world, definition }).pose);
    const { position, heading } = findCreatureStand(lying);
    const built = createCreature({ rapier: RAPIER, world, definition, position: position.setY(0), heading });
    const shift = built.pose.bodyNodes[0]!.clone().sub(lying.bodyNodes[0]!).setY(0).length();
    expect(shift).toBeLessThan(definition.stanceHeight * 0.05);
  });
});
