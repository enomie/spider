/** Steering on any surface: the held direction turns with the surface taken and is the world's again on the floor. */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { dampShare, signedAngle } from './math';
import type { MoveInput } from './move-input';

/** above this share of upright a body counts as on the floor */
export const LEVEL = 0.95;
/** how fast a held direction becomes the world's again on the floor, per second */
const RETURN_RATE = 6;
const identity = new Quaternion();

/** the held direction of `input`, carried by the control frame and laid into the surface below `up` */
export const onSurface = (out: Vector3, input: MoveInput, control: Quaternion, up: Vector3): Vector3 => {
  out.set(input.x, 0, input.z).applyQuaternion(control);
  return out.addScaledVector(up, -out.dot(up));
};

export function returnToWorld(control: Quaternion, up: Vector3, dt: number): void {
  if (up.y > LEVEL) control.slerp(identity, dampShare(RETURN_RATE, dt));
}

/** how far to turn `from` toward `to` about `axis` in `dt` seconds, at `turnRate` degrees per second; radians */
export function turnToward(from: Vector3, to: Vector3, axis: Vector3, turnRate: number, dt: number): number {
  const most = MathUtils.degToRad(turnRate) * dt;
  return MathUtils.clamp(signedAngle(from, to, axis), -most, most);
}
