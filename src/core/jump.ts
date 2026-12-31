import { Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';
import type { Surface } from './surface';

/** share of the stance height the body node keeps from any surface */
export const CLEARANCE = 0.65;

/** jump speed with no charge, as a share of the full one */
export const MIN_POWER = 0.75;

/** share of the full take-off speed a leap with no target in reach goes up and ahead with */
export const LEAP_SHARE = 0.75;

/** of `full` speed, what a jump charged to `share` of its power takes off with */
export const chargedSpeed = (full: number, share: number): number => full * (MIN_POWER + (1 - MIN_POWER) * share);

/** how a body shares out its push in a leap with no target in reach: of its full speed, what goes up and what goes ahead */
export interface LeapShape {
  rise: number;
  reach: number;
  /** its legs add the less ahead, the faster it already goes */
  fadesWithSpeed: boolean;
}

/** four legs push up and ahead alike */
export const LEVEL_LEAP: LeapShape = { rise: LEAP_SHARE * Math.SQRT1_2, reach: LEAP_SHARE * Math.SQRT1_2, fadesWithSpeed: false };

/** what such a leap leaves the ground with: the speed it has along `toward`, and its push `up` and ahead */
export function leapVelocity(shape: LeapShape, toward: Vector3, up: Vector3, speed: number, full: number, out: Vector3): Vector3 {
  const fade = shape.fadesWithSpeed ? Math.max(0, 1 - speed / full) : 1;
  return out.copy(toward).multiplyScalar(speed + full * shape.reach * fade).addScaledVector(up, full * shape.rise);
}

/** how far it is gathered, 0..1: down with the charge, held while it waits to push, then stretched in `seconds` */
export const gatherCoil = (coil: number, charge: { isHeld: boolean; power: number }, isWaiting: boolean, dt: number, seconds: number): number =>
  charge.isHeld ? Math.max(coil, 1 - (1 - charge.power) ** 2) : isWaiting ? coil : Math.max(0, coil - dt / seconds);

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
