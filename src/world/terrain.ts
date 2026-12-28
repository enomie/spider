import type RAPIER from '@dimforge/rapier3d-simd-compat';
import type { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { groundColor } from '../render/ground-color';
import { createLawn } from '../render/lawn';
import { PhysicsTiles } from './suspension/physics/terrainColliders';
import { LodTerrain } from './suspension/render/terrain';
import { ORIGIN } from './suspension/shared/origin';
import { OriginShifter } from './suspension/shared/originShifter';
import { setTerrain, TERRAIN_PRESETS } from './suspension/shared/terrain';
import { sampleTerrainHeightWorld } from './suspension/shared/terrainHeight';
import { refreshColliders } from './refresh-colliders';

/** height samples per frame for the ground colliders ahead */
const SAMPLE_BUDGET = 2500;

/** Selects the terrain; must run before anything samples heights. Returns the height at a local position. */
export function useTerrain(): (x: number, z: number) => number {
  setTerrain(TERRAIN_PRESETS.default!);
  return (x, z) => sampleTerrainHeightWorld(x + ORIGIN.x, z + ORIGIN.z);
}

/**
 * Everything that has to move when the floating origin shifts: Rapier bodies (the ground tiles) and the colliders
 * without a body (obstacles).
 */
export function shiftColliders(world: RAPIER.World, dx: number, dz: number): void {
  world.forEachRigidBody((body) => {
    const at = body.translation();
    body.setTranslation({ x: at.x - dx, y: at.y, z: at.z - dz }, false);
  });
  world.forEachCollider((collider) => {
    if (collider.parent()) return;
    const at = collider.translation();
    collider.setTranslation({ x: at.x - dx, y: at.y, z: at.z - dz });
  });
}

/** Infinite terrain from `suspension`: LOD visuals, ground colliders near the creature, floating origin. */
export function createTerrain(rapier: typeof RAPIER, world: RAPIER.World, scene: Scene) {
  const visuals = new LodTerrain();
  // the terrain copy stays unchanged: only its color is replaced from here
  visuals.material.colorNode = groundColor();
  const lawn = createLawn();
  scene.add(visuals.root, lawn.mesh);
  const tiles = new PhysicsTiles(rapier, world);
  const origin = new OriginShifter();
  origin.on((dx, dz) => shiftColliders(world, dx, dz));
  origin.on(() => visuals.onOriginShift());
  tiles.update(0, 0);

  return {
    /** register what else has to move with the origin */
    onShift: (listener: (dx: number, dz: number) => void) => origin.on(listener),
    /** call before the creature update, with its local position */
    update(x: number, z: number): void {
      if (!origin.update(x, z)) tiles.update(x, z, SAMPLE_BUDGET);
      lawn.update(x, z);
      // makes changed colliders visible to ray casts
      refreshColliders(world);
    },
    render(renderer: WebGPURenderer, camera: PerspectiveCamera): void {
      visuals.update(camera.position.x, camera.position.y, camera.position.z);
      visuals.beforeRender(renderer, camera);
    },
  };
}
