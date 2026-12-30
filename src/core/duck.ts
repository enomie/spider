/** Getting low and under things, shared by all who walk: how far down it is and whether something is in the way. */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from './surface';
import { WORLD_UP } from './math';

/** an underside faces down at least this much */
const UNDERSIDE = -0.5;

export interface Duck {
  /** told to duck */
  isDucking: boolean;
  /** how far down it is, 0..1 */
  duck: number;
}

/** goes down or up at `rate` per second; it stays down while something `isCovered` it */
export function stepDuck(state: Duck, rate: number, dt: number, isCovered: () => boolean): void {
  const isDown = state.isDucking || (state.duck > 0 && isCovered());
  state.duck += MathUtils.clamp(Number(isDown) - state.duck, -rate * dt, rate * dt);
}

/** whether something hangs over one of the spots on the ground, higher than `low` and lower than `high` */
export function createHeadroom(surface: Surface) {
  const from = new Vector3();
  const to = new Vector3();
  const hit = new Vector3();
  const normal = new Vector3();
  return (spots: readonly Vector3[], low: number, high: number): boolean =>
    spots.some((spot) => {
      from.copy(spot).addScaledVector(WORLD_UP, low);
      to.copy(spot).addScaledVector(WORLD_UP, high);
      return surface.cast(from, to, hit, normal) && normal.y < UNDERSIDE;
    });
}
