/** Where hips and shoulders are with the trunk reared up: the one place that knows the shape of it. */
import { MathUtils, Vector3 } from 'three';
import { RADIANS } from '../math';
import { LIFTS } from './stand-up';

const axis = new Vector3();
const line = new Vector3();

/**
 * Moves `hips` and `shoulders` as far as `upright` (0..1) says, the trunk ending `steepest` degrees up. The hips go back
 * first, by what brings the middle of the trunk over the hind paws.
 */
export function rearUp(hips: Vector3, shoulders: Vector3, up: Vector3, forward: Vector3, upright: number, steepest: number): void {
  if (upright <= 0) return;
  line.subVectors(shoulders, hips);
  const length = line.length();
  const flat = Math.asin(MathUtils.clamp(line.dot(up) / length, -1, 1));
  const rise = Math.max(0, steepest * RADIANS - flat) * MathUtils.smoothstep(upright, LIFTS / 2, 1);
  const back = MathUtils.smoothstep(upright, 0, LIFTS * 2) * (length / 2) * Math.cos(steepest * RADIANS);
  hips.addScaledVector(forward, -back);
  axis.crossVectors(line, up).normalize();
  shoulders.copy(line.applyAxisAngle(axis, rise)).add(hips);
}
