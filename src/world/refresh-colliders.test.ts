import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCreature } from '../core/creature';
import { createCreatureRagdoll } from '../core/creature-ragdoll';
import { PRESETS } from '../shared/presets';
import { refreshColliders } from './refresh-colliders';
import { createTestFloor } from './test-floor';

const FRAME = 1 / 60;
const createWorld = () => new RAPIER.World({ x: 0, y: -9.81, z: 0 });

describe('collider refresh', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('makes a new collider visible to ray casts', () => {
    const world = createWorld();
    world.createCollider(RAPIER.ColliderDesc.ball(1));
    refreshColliders(world);
    const ray = new RAPIER.Ray({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 });
    expect(world.castRay(ray, 10, true)?.timeOfImpact).toBeCloseTo(4);
  });

  it('leaves a lying ragdoll at rest', () => {
    const world = createWorld();
    createTestFloor(RAPIER, world);
    refreshColliders(world);
    const definition = PRESETS[0]!;
    const creature = createCreature({ rapier: RAPIER, world, definition });
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose: creature.pose });
    // as the game runs it: one refresh per frame beside the ragdoll's own steps
    for (let i = 0; i < 360; i++) {
      refreshColliders(world);
      ragdoll.update(FRAME);
    }
    expect(ragdoll.speed).toBeLessThan(0.3);
  });
});
