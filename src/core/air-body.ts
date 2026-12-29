/**
 * How every body turns in the air: it has a spin, and its legs and tail change that spin only so fast. No pose and no
 * orientation is blended; where it points is what the spin made of it.
 */
import { Quaternion, Vector3 } from 'three';

/** fastest a body turns in the air, radians per second, and fastest it changes that, per second */
const MAX_SPIN = 12;
const SPIN_CHANGE = 60;

const delta = new Quaternion();
const wanted = new Vector3();
const axis = new Vector3();

/** One tick toward `target`, which it wants to meet in `seconds`. */
export function turnAirBody(orientation: Quaternion, spin: Vector3, target: Quaternion, seconds: number, dt: number): void {
  delta.copy(orientation).invert().premultiply(target);
  // the short way round
  const sign = delta.w < 0 ? -1 : 1;
  wanted.set(delta.x, delta.y, delta.z).multiplyScalar(sign);
  const sine = wanted.length();
  const angle = 2 * Math.atan2(sine, delta.w * sign);
  if (sine > 1e-9) wanted.multiplyScalar(Math.min(MAX_SPIN, angle / Math.max(dt, seconds)) / sine);
  spin.add(wanted.sub(spin).clampLength(0, SPIN_CHANGE * dt));
  const rate = spin.length();
  if (rate > 1e-9) orientation.premultiply(delta.setFromAxisAngle(axis.copy(spin).divideScalar(rate), rate * dt));
}
