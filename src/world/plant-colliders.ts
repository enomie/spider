import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import type { Capsule } from '../plants/core';

/** Fixed colliders for the wood of plants, so creatures can hold on to it. */
export function createPlantColliders(rapier: typeof RAPIER, world: RAPIER.World, capsules: readonly Capsule[]) {
  const rotation = new Quaternion();
  const way = new Vector3();
  const colliders = capsules.map(({ from, to, radius }) => {
    way.subVectors(to, from);
    const length = way.length();
    rotation.setFromUnitVectors(new Vector3(0, 1, 0), way.divideScalar(length));
    const middle = way.multiplyScalar(length / 2).add(from);
    return world.createCollider(
      rapier.ColliderDesc.capsule(length / 2, radius)
        .setTranslation(middle.x, middle.y, middle.z)
        .setRotation(rotation),
    );
  });
  return {
    dispose(): void {
      for (const collider of colliders) world.removeCollider(collider, false);
    },
  };
}
