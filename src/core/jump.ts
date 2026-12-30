import { Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';
import type { Surface } from './surface';

/** jump speed with no charge, as a share of the full one */
export const MIN_POWER = 0.75;

/** share of the full take-off speed a leap with no target in reach goes up and ahead with */
export const LEAP_SHARE = 0.75;

/** of `full` speed, what a jump charged to `share` of its power takes off with */
export const chargedSpeed = (full: number, share: number): number => full * (MIN_POWER + (1 - MIN_POWER) * share);

/** jump times tried, as factors of the time of the most economic throw: low and fast first */
const TIME_FACTORS = [0.7, 1, 1.3, 1.7];
const SEGMENTS = 24;

export interface JumpPath {
  from: Vector3;
  velocity: Vector3;
  duration: number;
}

export function jumpPathPoint(path: JumpPath, time: number, out: Vector3): Vector3 {
  out.copy(path.from).addScaledVector(path.velocity, time);
  out.y -= (GRAVITY * time * time) / 2;
  return out;
}

/**
 * Ballistic path from `from` to `to` that needs at most `maxSpeed` at take-off and keeps `clearance` from geometry
 * between its ends; null if there is none.
 */
export function planJumpPath(
  surface: Surface,
  from: Vector3,
  to: Vector3,
  maxSpeed: number,
  clearance: number,
): JumpPath | null {
  const distance = from.distanceTo(to);
  if (distance < 1e-3 || surface.distanceTo(to) < clearance) return null;
  const economic = Math.sqrt((2 * distance) / GRAVITY);
  const previous = new Vector3();
  const point = new Vector3();
  const hit = new Vector3();

  for (const factor of TIME_FACTORS) {
    const duration = economic * factor;
    const velocity = new Vector3().subVectors(to, from).divideScalar(duration);
    velocity.y += (GRAVITY * duration) / 2;
    if (velocity.length() > maxSpeed) continue;
    const path: JumpPath = { from: from.clone(), velocity, duration };

    previous.copy(from);
    let isClear = true;
    for (let i = 1; i <= SEGMENTS && isClear; i++) {
      jumpPathPoint(path, (duration * i) / SEGMENTS, point);
      const isNearEnd = point.distanceTo(to) < 2 * clearance || point.distanceTo(from) < 2 * clearance;
      isClear = !surface.cast(previous, point, hit) && (isNearEnd || surface.distanceTo(point) >= clearance);
      previous.copy(point);
    }
    if (isClear) return path;
  }
  return null;
}
