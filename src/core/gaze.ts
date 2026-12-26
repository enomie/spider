import { MathUtils, type Vector3 } from 'three';

/** radians the point has to move before the gaze follows */
const THRESHOLD = 0.1;
/** seconds until it does */
export const REACTION = 0.18;
/** how fast it then turns, radians per second */
const SPEED = 4;

/** the shorter way round */
const wrap = (angle: number): number => MathUtils.euclideanModulo(angle + Math.PI, 2 * Math.PI) - Math.PI;

/**
 * Where something looks, as an angle from straight ahead. It does not trail its point smoothly: it waits, then turns
 * quickly, and ignores small movements.
 */
export function createGaze() {
  let held = 0;
  let waited = 0;
  const gaze = {
    yaw: 0,
    /** `toward` is the point in the space of the looking body, null for none */
    update(toward: Vector3 | null, dt: number): void {
      const around = toward ? Math.atan2(toward.x, toward.z) : 0;
      // coming back to straight ahead is not worth a threshold, or a small angle would stay forever
      const isHome = !toward && held !== 0;
      waited = isHome || Math.abs(wrap(around - held)) > THRESHOLD ? waited + dt : 0;
      if (waited >= REACTION) {
        held = around;
        waited = 0;
      }
      gaze.yaw = wrap(gaze.yaw + MathUtils.clamp(wrap(held - gaze.yaw), -SPEED * dt, SPEED * dt));
    },
  };
  return gaze;
}
