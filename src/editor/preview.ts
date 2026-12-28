/** The shaped body in motion: walking, galloping and climbing a wall, on a floor of its own. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { BoxGeometry, Group, Mesh, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { mirrorBodyNet, type BodyNet } from '../core/skeleton/body-net';
import type { BindSkeleton } from '../core/skeleton/body-fit';
import { createLocomotion } from '../core/skeleton/locomotion';
import { createBodyVisual } from '../render/skeleton/body-visual';
import { createSkeletonVisual, TIGER_FLUSH_JOINTS } from '../render/skeleton/skeleton-visual';
import { createTiger } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { createTestFloor } from '../world/test-floor';

export const MOVEMENTS = ['walk', 'gallop', 'climb'] as const;
export type Movement = (typeof MOVEMENTS)[number];

/** longer steps would tear the movement apart */
const LONGEST_STEP = 1 / 30;
/** seconds after which a movement starts over */
const LENGTH: Record<Movement, number> = { walk: 30, gallop: 20, climb: 7 };
const WALL = { width: 6, height: 8, depth: 1, ahead: 3 } as const;

export async function createPreview(net: BodyNet, bind: BindSkeleton, movement: Movement) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  const root = new Group();
  const wallMaterial = new MeshStandardNodeMaterial({ color: 0x6a665f, roughness: 0.9 });
  const wallShape = new BoxGeometry(WALL.width, WALL.height, WALL.depth);
  if (movement === 'climb') {
    const z = WALL.ahead + WALL.depth / 2;
    world.createCollider(RAPIER.ColliderDesc.cuboid(WALL.width / 2, WALL.height / 2, WALL.depth / 2).setTranslation(0, WALL.height / 2, z));
    const wall = new Mesh(wallShape, wallMaterial);
    wall.position.set(0, WALL.height / 2, z);
    root.add(wall);
  }
  world.step();

  const body = createBodyVisual(mirrorBodyNet(net, bind.segments), bind.poses);
  const skeleton = createSkeletonVisual(bind.segments, undefined, TIGER_FLUSH_JOINTS);
  skeleton.showBones(false);
  root.add(body.root, skeleton.root);

  const start = () =>
    createLocomotion({ rapier: RAPIER, world, definition: createTiger(), animal: TIGER_MOTION, segments: bind.segments, position: new Vector3() });
  let tiger = start();
  let time = 0;

  return {
    root,
    get center(): Readonly<Vector3> {
      return tiger.center;
    },
    update(dt: number): void {
      const step = Math.min(dt, LONGEST_STEP);
      time += step;
      if (time > LENGTH[movement]) {
        time = 0;
        tiger = start();
      }
      tiger.update(step, { x: 0, z: 1, isSprinting: movement === 'gallop' });
      const poses = tiger.pose();
      body.update(poses);
      skeleton.update(
        poses,
        tiger.paws.filter((paw) => paw.claws > 0).map((paw) => ({ toes: paw.chain.toes, into: paw.normal.clone().negate(), amount: paw.claws })),
      );
    },
    dispose(): void {
      body.dispose();
      skeleton.dispose();
      wallShape.dispose();
      wallMaterial.dispose();
      root.removeFromParent();
      world.free();
    },
  };
}
