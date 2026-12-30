/** Where hips and shoulders are with the trunk reared up: the one place that knows the shape of it. */
import { MathUtils, Vector3 } from 'three';
import { RADIANS, WORLD_UP } from '../math';
import { LIFTS } from './stand-up';

/** on ground steeper than this it does not go on two legs, degrees */
export const STEEPEST_UPRIGHT = 32;
/** come down for a slope, it rises again only once the ground is this level, degrees */
export const LEVEL_AGAIN = 20;

const axis = new Vector3();
const line = new Vector3();

/** how steep ground with this normal is, degrees */
export const slopeOf = (normal: Vector3): number => Math.acos(MathUtils.clamp(normal.y, -1, 1)) / RADIANS;

/**
 * Moves `hips` and `shoulders` as far as `upright` (0..1) says, the trunk ending `steepest` degrees up from level, and
 * bent over further the steeper the ground is. The hips go back first, by what brings the middle of the trunk over the
 * hind paws.
 */
export function rearUp(hips: Vector3, shoulders: Vector3, ground: Vector3, forward: Vector3, upright: number, steepest: number, lift = 0, ahead = 0): void {
  if (upright <= 0) return;
  line.subVectors(shoulders, hips);
  const length = line.length();
  const flat = Math.asin(MathUtils.clamp(line.y / length, -1, 1));
  const to = steepest - Math.min(slopeOf(ground), STEEPEST_UPRIGHT);
  const rise = Math.max(0, to * RADIANS - flat) * MathUtils.smoothstep(upright, LIFTS / 2, 1);
  const back = MathUtils.smoothstep(upright, 0, LIFTS * 2) * (ahead + (length / 2) * Math.cos(to * RADIANS));
  hips.addScaledVector(forward, -back);
  // the legs stretch under it
  hips.y += lift * MathUtils.smoothstep(upright, LIFTS, 1);
  axis.crossVectors(line, WORLD_UP).normalize();
  shoulders.copy(line.applyAxisAngle(axis, rise)).add(hips);
}
