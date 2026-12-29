/** What the ragdoll tests of the creatures share. Test support. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { createTestFloor } from '../world/test-floor';
import { snapshotPose } from './creature-ragdoll';

export const FRAME = 1 / 60;
export const DEGREES = Math.PI / 180;

/** falling and getting up take longer the bigger the creature is */
export const slowness = (scale = 1) => Math.max(1, Math.sqrt(scale));

export const createWorld = () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  return world;
};

export const points = (pose: ReturnType<typeof snapshotPose>) => [...pose.bodyNodes, ...pose.legs.flatMap((leg) => leg.points.slice(0, leg.segmentCount + 1))];
