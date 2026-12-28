import { Quaternion, Vector3 } from 'three';
import type { PlantNode } from './grow';

/** how fast a broken piece starts to turn, radians per second, and what speeds it up */
const TOPPLE = { start: 0.25, pull: 2.5 };
/** turn a piece makes at least, radians */
const LEAST_TURN = 0.2;
/** nodes whose height above the ground is asked for, at most */
const SAMPLES = 32;

export interface FallOptions {
  /** height of the ground, in the coordinates of the nodes */
  groundAt: (x: number, z: number) => number;
  /** where a piece without a heavy side falls, such as the way of the shot */
  push: Vector3;
  gravity: number;
  /** it lies on wood at least this thick; thinner wood may sink into the ground */
  minRadius: number;
}

export type Fall = ReturnType<typeof createFall>;

/**
 * The fall of a broken piece, whose first node is where it broke: it turns about that point, sinks until its wood meets
 * the ground and stays. A host shows it by putting `about` of the piece at `position`, turned by `turn`.
 */
export function createFall(nodes: readonly PlantNode[], { groundAt, push, gravity, minRadius }: FallOptions) {
  const about = nodes[0]!.position.clone();
  const position = about.clone();
  const turn = new Quaternion();

  // falls to the side its weight is on; a straight stem falls away from the push
  const weight = nodes.reduce((sum, node) => sum.addScaledVector(node.position, node.radius ** 2), new Vector3());
  weight.divideScalar(nodes.reduce((sum, node) => sum + node.radius ** 2, 0)).sub(about);
  const aside = new Vector3(weight.x, 0, weight.z);
  if (aside.length() < 0.2 * weight.length()) aside.set(push.x, 0, push.z);
  if (aside.lengthSq() < 1e-6) aside.set(1, 0, 0);
  aside.normalize();
  const axis = new Vector3(aside.z, 0, -aside.x);
  const end = Math.max(LEAST_TURN, Math.PI / 2 - Math.atan2(weight.dot(aside), weight.y));

  const thick = nodes.filter((node) => node.radius >= minRadius);
  const wood = thick.length > 1 ? thick : nodes;
  const every = Math.ceil(wood.length / SAMPLES);
  const support = wood.filter((_, index) => index % every === 0 || index === wood.length - 1);

  const place = (point: Vector3, out = new Vector3()): Vector3 => out.copy(point).sub(about).applyQuaternion(turn).add(position);
  const point = new Vector3();
  const clearance = () =>
    Math.min(...support.map((node) => {
      const { x, y, z } = place(node.position, point);
      // the end at the break may sink to its middle, or a thick foot would hold the whole piece up in the air
      return y - (node === nodes[0] ? 0 : node.radius) - groundAt(x, z);
    }));

  let angle = 0;
  let turnSpeed = TOPPLE.start;
  let fallSpeed = 0;
  let isResting = false;

  return {
    about,
    position,
    turn,
    place,
    get isResting(): boolean {
      return isResting;
    },
    /** true in the step in which it comes to rest */
    update(seconds: number): boolean {
      if (isResting) return false;
      turnSpeed += TOPPLE.pull * Math.sin(Math.max(angle, LEAST_TURN)) * seconds;
      angle = Math.min(end, angle + turnSpeed * seconds);
      turn.setFromAxisAngle(axis, angle);
      fallSpeed += gravity * seconds;
      position.y -= fallSpeed * seconds;
      const above = clearance();
      if (above <= 0) {
        position.y -= above;
        fallSpeed = 0;
      }
      isResting = angle >= end && above <= 0;
      return isResting;
    },
  };
}
