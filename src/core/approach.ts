/**
 * The path from the air onto a spot: toward a point in front of the surface, then onto it along its normal, braking.
 * The time left is always known. Knows nothing of the body that follows it.
 */
import { MathUtils, QuadraticBezierCurve3, Vector3 } from 'three';
import type { Surface } from './surface';

/** how far in front of the surface the path turns onto its normal, in clearances */
const LEAD_IN = 5;
/** speed at touch down, as a share of the cruising speed */
const TOUCH_SPEED = 0.15;
/** shortest approach, seconds */
const MIN_TIME = 0.5;
const SEGMENTS = 24;

export interface Approach {
  duration: number;
  /** speed with which it touches down */
  touchSpeed: number;
  /** position after `time` seconds */
  at(time: number, out: Vector3): Vector3;
  /** the points of the path, to be moved with an origin shift */
  points: readonly Vector3[];
}

/**
 * From `from`, moving at `startSpeed`, to `to`, which lies `clearance` off a surface with `normal`; null if the path
 * comes closer to geometry than that between its ends.
 */
export function planApproach(
  surface: Surface,
  from: Vector3,
  to: Vector3,
  normal: Vector3,
  startSpeed: number,
  speed: number,
  clearance: number,
  impact = 0,
): Approach | null {
  const reach = Math.min(clearance * LEAD_IN, from.distanceTo(to) * 0.6);
  const curve = new QuadraticBezierCurve3(from.clone(), to.clone().addScaledVector(normal, reach), to.clone());
  curve.arcLengthDivisions = SEGMENTS * 4;

  const previous = from.clone();
  const point = new Vector3();
  const hit = new Vector3();
  for (let i = 1; i <= SEGMENTS; i++) {
    curve.getPointAt(i / SEGMENTS, point);
    const isNearEnd = point.distanceTo(to) < 2 * clearance || point.distanceTo(from) < 2 * clearance;
    if (surface.cast(previous, point, hit) || (!isNearEnd && surface.distanceTo(point) < clearance * 0.9)) return null;
    previous.copy(point);
  }

  const length = curve.getLength();
  const touchSpeed = speed * (TOUCH_SPEED + impact * (1 - TOUCH_SPEED) * 0.6);
  const duration = Math.max(MIN_TIME, (2 * length) / (speed + touchSpeed));
  // a cubic in the way covered, from the speed it has to the touch down speed; bounded so that it never turns back
  const most = (3 * length) / duration;
  const first = Math.min(startSpeed, most) * duration;
  const last = Math.min(touchSpeed, most) * duration;

  return {
    duration,
    touchSpeed,
    points: [curve.v0, curve.v1, curve.v2],
    at(time, out) {
      const t = MathUtils.clamp(time / duration, 0, 1);
      const covered = (t ** 3 - 2 * t ** 2 + t) * first + (3 * t ** 2 - 2 * t ** 3) * length + (t ** 3 - t ** 2) * last;
      return curve.getPointAt(length > 0 ? MathUtils.clamp(covered / length, 0, 1) : 1, out);
    },
  };
}
