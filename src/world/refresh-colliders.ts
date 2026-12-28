import type RAPIER from '@dimforge/rapier3d-simd-compat';

/**
 * Makes new and moved colliders visible to ray casts: a step that takes no time, so it moves no body. A step with time
 * would simulate a ragdoll a second time, without its joint ranges.
 */
export function refreshColliders(world: RAPIER.World): void {
  const { timestep } = world;
  world.timestep = 0;
  world.step();
  world.timestep = timestep;
}
