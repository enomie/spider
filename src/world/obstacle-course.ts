import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { BoxGeometry, CylinderGeometry, Euler, Group, Mesh, MeshStandardMaterial, Quaternion, type Material } from 'three';

export interface Block {
  /** box: width, height, length. cylinder: radius, length */
  size: [number, number, number] | [number, number];
  position: [number, number, number];
  rotation?: [number, number, number];
  /** drawn see-through, so a creature behind or under it stays visible */
  isRoof?: boolean;
}

/** Lanes side by side, all reached by running forward (+z) from their start. */
export const LANES = { logs: 0, ceiling: -8, gap: 8, pillar: -16, tunnel: 16, overhang: -24, stairs: 24 } as const;

/** a wall leaning toward the start */
const LEAN = 0.5;

/** a log lying across the way */
export const createLog = (x: number, z: number, radius: number, length: number): Block => ({
  size: [radius, length],
  position: [x, radius * 0.8, z],
  rotation: [0, 0, Math.PI / 2],
});

/** how a rock sits: its height and the height of its middle as shares of its size, and how it is tipped */
export interface RockShape {
  height: number;
  middle: number;
  tipX: number;
  tipZ: number;
}

export const createRock = (x: number, z: number, size: number, turn: number, { height, middle, tipX, tipZ }: RockShape): Block => ({
  size: [size, size * height, size * 1.2],
  position: [x, size * middle, z],
  rotation: [tipX, turn, tipZ],
});

const log = (z: number, radius: number): Block => createLog(LANES.logs, z, radius, 5);
const rock = (x: number, z: number, size: number, turn: number): Block =>
  createRock(x, z, size, turn, { height: 0.7, middle: 0.15, tipX: 0.3, tipZ: 0.2 });

export const BLOCKS: readonly Block[] = [
  log(4, 0.2),
  log(6, 0.35),
  // step up, then an outer edge back down
  { size: [5, 0.6, 3], position: [LANES.logs, 0.3, 10] },
  rock(-1.2, 14, 1.2, 0.4),
  rock(0.8, 15, 0.9, 1.3),
  rock(0, 16.5, 1.5, 2.2),
  // wall with a ceiling reaching back towards the start
  { size: [5, 4.5, 0.6], position: [LANES.ceiling, 2.25, 9.3] },
  { size: [5, 0.5, 5], position: [LANES.ceiling, 4.25, 6.5], isRoof: true },
  // two platforms with a gap between them
  { size: [4, 1, 4], position: [LANES.gap, 0.5, 6] },
  { size: [4, 1, 4], position: [LANES.gap, 0.5, 11] },
  { size: [1.2, 5], position: [LANES.pillar, 2.5, 8] },
  // tunnel
  { size: [0.4, 1.6, 7], position: [LANES.tunnel - 1.7, 0.8, 8] },
  { size: [0.4, 1.6, 7], position: [LANES.tunnel + 1.7, 0.8, 8] },
  { size: [3.8, 0.3, 7], position: [LANES.tunnel, 1.75, 8], isRoof: true },
  { size: [5, 5, 0.6], position: [LANES.overhang, 2.5 * Math.cos(LEAN) - 0.1, 8], rotation: [-LEAN, 0, 0] },
  // stairs
  { size: [4, 0.5, 2], position: [LANES.stairs, 0.25, 5] },
  { size: [4, 1, 2], position: [LANES.stairs, 0.5, 7] },
  { size: [4, 1.5, 2], position: [LANES.stairs, 0.75, 9] },
  { size: [4, 2, 2], position: [LANES.stairs, 1, 11] },
];

/** Colliders and matching meshes for every block, standing on the ground `groundAt` reports (flat by default). */
export function createObstacleCourse(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  groundAt: (x: number, z: number) => number = () => 0,
  blocks: readonly Block[] = BLOCKS,
  materials?: { solid: Material; roof: Material },
): Group {
  const group = new Group();
  const solid = materials?.solid ?? new MeshStandardMaterial({ color: 0x7d6b58, roughness: 0.9 });
  const roof = materials?.roof ?? new MeshStandardMaterial({ color: 0x8b8f99, transparent: true, opacity: 0.22, depthWrite: false });
  const rotation = new Quaternion();
  const euler = new Euler();

  for (const block of blocks) {
    const [x, height, z] = block.position;
    const y = height + groundAt(x, z);
    rotation.setFromEuler(euler.set(...(block.rotation ?? [0, 0, 0])));
    const [a, b, c] = block.size;
    const collider =
      c === undefined ? rapier.ColliderDesc.cylinder(b / 2, a) : rapier.ColliderDesc.cuboid(a / 2, b / 2, c / 2);
    world.createCollider(collider.setTranslation(x, y, z).setRotation(rotation));

    const geometry = c === undefined ? new CylinderGeometry(a, a, b, 24) : new BoxGeometry(a, b, c);
    const mesh = new Mesh(geometry, block.isRoof ? roof : solid);
    mesh.position.set(x, y, z);
    mesh.quaternion.copy(rotation);
    mesh.castShadow = !block.isRoof;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
