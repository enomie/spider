import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { BoxGeometry, GridHelper, Group, Mesh, MeshStandardMaterial } from 'three';

const SIZE = 400;
const THICKNESS = 1;

/** Flat ground with its top at y = 0: collider and matching mesh. */
export function createTestFloor(rapier: typeof RAPIER, world: RAPIER.World): Group {
  world.createCollider(
    rapier.ColliderDesc.cuboid(SIZE / 2, THICKNESS / 2, SIZE / 2).setTranslation(0, -THICKNESS / 2, 0),
  );
  const slab = new Mesh(new BoxGeometry(SIZE, THICKNESS, SIZE), new MeshStandardMaterial({ color: 0x55604f }));
  slab.position.y = -THICKNESS / 2;
  slab.receiveShadow = true;
  const grid = new GridHelper(SIZE, SIZE, 0x222222, 0x3c4438);
  grid.position.y = 0.002;
  return new Group().add(slab, grid);
}
