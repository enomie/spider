/** Small calculations every movement needs, for creatures and skeleton animals alike. */
import { Vector3 } from 'three';

/** straight up in the world; shared, never changed in place */
export const WORLD_UP = new Vector3(0, 1, 0);
/** radians per degree */
export const RADIANS = Math.PI / 180;

const scratch = { x: 0, y: 0, z: 0 };

/** the same angle within -π..π, radians */
export const wrapAngle = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** angle from `from` to `to` about the unit vector `axis`, radians */
export function signedAngle(from: Vector3, to: Vector3, axis: Vector3): number {
  scratch.x = from.y * to.z - from.z * to.y;
  scratch.y = from.z * to.x - from.x * to.z;
  scratch.z = from.x * to.y - from.y * to.x;
  return Math.atan2(scratch.x * axis.x + scratch.y * axis.y + scratch.z * axis.z, from.dot(to));
}

/** share of the way to a goal covered in `dt` seconds by something closing on it at `rate` per second */
export const dampShare = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** `value` on its way to `goal`, at most `most` further */
export const moveToward = (value: number, goal: number, most: number): number => value + Math.max(-most, Math.min(most, goal - value));
