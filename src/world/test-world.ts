import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { createTestFloor } from './test-floor';

type Rapier = typeof RAPIER;

/**
 * The world most physics tests start in: earth gravity and the test floor, plus what `fill` adds, stepped once so that
 * rays find the colliders.
 */
export async function createTestWorld(
  rapier: Rapier,
  ...fill: ((rapier: Rapier, world: RAPIER.World) => unknown)[]
): Promise<RAPIER.World> {
  await rapier.init();
  const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(rapier, world);
  for (const add of fill) add(rapier, world);
  world.step();
  return world;
}
