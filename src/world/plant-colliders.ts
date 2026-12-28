import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { capsulePose, type Capsule } from '../plants/core';

/** Fixed colliders for the wood of plants, so creatures can hold on to it. */
export function createPlantColliders(rapier: typeof RAPIER, world: RAPIER.World, capsules: readonly Capsule[]) {
  const colliders = capsules.map((capsule) => {
    const { center, rotation, halfLength, radius } = capsulePose(capsule);
    return world.createCollider(
      rapier.ColliderDesc.capsule(halfLength, radius)
        .setTranslation(center.x, center.y, center.z)
        .setRotation(rotation),
    );
  });
  return {
    dispose(): void {
      for (const collider of colliders) world.removeCollider(collider, false);
    },
  };
}
