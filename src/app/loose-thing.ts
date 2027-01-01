/** A thing in no hands: a rigid body of boxes that falls, lies and can be run into. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Euler, Quaternion, Vector3 } from 'three';
import type { HoldableBox } from '../shared/holdable-shape';

/** collision groups of what is no ground to stand on */
const NOT_GROUND = 0x0002ffff;
/** slower than this it lies, meters per second */
const STILL = 0.05;

export function createLooseThing(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  boxes: readonly HoldableBox[],
  mass: number,
  /** `isGround`: it can be stood on. `isUpright`: it turns about the vertical only */
  { isGround = false, isUpright = false } = {},
) {
  let body: RAPIER.RigidBody | null = null;
  const position = new Vector3();
  const turn = new Quaternion();

  const take = (): void => {
    if (body) world.removeRigidBody(body);
    body = null;
  };

  return {
    position,
    turn,
    get isLoose() {
      return body !== null;
    },
    /** it may still move, so the world has to run */
    get isAwake() {
      return body !== null && !body.isSleeping();
    },
    get isStill() {
      if (!body) return true;
      const { x, y, z } = body.linvel();
      return body.isSleeping() || Math.hypot(x, y, z) < STILL;
    },
    release(at: Vector3, facing: Quaternion): void {
      take();
      position.copy(at);
      turn.copy(facing);
      body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(facing));
      if (isUpright) body.setEnabledRotations(false, true, false, true);
      for (const { size, at: offset, rake = 0 } of boxes) {
        const collider = rapier.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
          .setTranslation(...offset)
          .setRotation(new Quaternion().setFromEuler(new Euler(rake, 0, 0)))
          .setMass(mass / boxes.length);
        if (!isGround) collider.setCollisionGroups(NOT_GROUND);
        world.createCollider(collider, body);
      }
    },
    take,
    /** reads where the physics has it */
    update(): void {
      if (!body) return;
      position.copy(body.translation());
      turn.copy(body.rotation());
    },
    shift(x: number, z: number): void {
      position.x -= x;
      position.z -= z;
      body?.setTranslation(position, true);
    },
  };
}
