/**
 * How every body turns in the air: it has a spin, and its legs and tail change that spin only so fast. No pose and no
 * orientation is blended; where it points is what the spin made of it.
 */
import { Quaternion, Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';
import type { RagdollSegment } from './ragdoll';

/** how hard muscles swing a limb, against the rate it would swing by its own weight */
const SWING = 6;

export interface AirLimits {
  /** fastest it turns, radians per second, and fastest it changes that, per second */
  spin: number;
  change: number;
}

/**
 * What swinging everything that is not trunk can do to the trunk: it takes its share of the inertia of the whole, at the
 * rate a limb of that length swings.
 */
export function airLimits(segments: readonly RagdollSegment[], trunk: readonly number[]): AirLimits {
  /** from the trunk to the far end of each segment */
  const reach: number[] = [];
  let [swung, mass, length, still] = [0, 0, 0, 0];
  segments.forEach((segment, i) => {
    const isTrunk = trunk.includes(i);
    reach[i] = isTrunk ? 0 : segment.length + (reach[segment.parent] ?? 0);
    if (isTrunk) {
      still += segment.mass;
      length += segment.length;
    } else {
      mass += segment.mass;
      swung += segment.mass * (reach[i]! - segment.length / 2) ** 2;
    }
  });
  const rate = SWING * Math.sqrt(GRAVITY / Math.sqrt((3 * swung) / mass));
  const spin = (rate * swung) / (swung + (still * length ** 2) / 12);
  return { spin, change: spin * rate };
}

const delta = new Quaternion();
const wanted = new Vector3();
const axis = new Vector3();

/** One tick toward `target`, which it wants to meet in `seconds`; returns the angle that was left before it. */
export function turnAirBody(
  orientation: Quaternion, spin: Vector3, target: Quaternion, seconds: number, dt: number, limits: AirLimits,
): number {
  delta.copy(orientation).invert().premultiply(target);
  // the short way round
  const sign = delta.w < 0 ? -1 : 1;
  wanted.set(delta.x, delta.y, delta.z).multiplyScalar(sign);
  const sine = wanted.length();
  const angle = 2 * Math.atan2(sine, delta.w * sign);
  if (sine > 1e-9) wanted.multiplyScalar(Math.min(limits.spin, angle / Math.max(dt, seconds)) / sine);
  spin.add(wanted.sub(spin).clampLength(0, limits.change * dt));
  const rate = spin.length();
  if (rate > 1e-9) orientation.premultiply(delta.setFromAxisAngle(axis.copy(spin).divideScalar(rate), rate * dt));
  return angle;
}
