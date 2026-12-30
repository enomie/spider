/**
 * A paw off the ground that does not step: reaching for a spot the body chooses, flying around a leap, carried along, and
 * set down again.
 */
import { Vector3 } from 'three';
import type { Surface } from '../surface';
import { liftFoot, swingFoot, type Limb } from '../step-planner';
import type { Girdle } from './body-path';
import { PAW_SPEED, SETTLE, type Paws } from './paw';
import type { PawPlaces } from './paw-places';

/** the least time a paw off the ground is given to reach its goal, seconds, and the steps of a tick on the way */
const SHORTEST = 0.05;
const STEPS = 4;

export function createPawFlight(surface: Surface, feet: Paws, { limbOf }: PawPlaces) {
  const anchor = new Vector3();
  const ahead = new Vector3();
  return {
      /**
     * One tick of a paw toward `place`, a spot the body chooses for it (on a ledge, over a wall); `isNew` starts a swing
     * of `duration` seconds.
     */
    reach(dt: number, i: number, girdle: Girdle, place: Vector3, isNew: boolean, duration: number): void {
      const leg = feet[i]!;
      const limbAt = (): Limb => {
        const limb = limbOf(leg, girdle, 0, 0);
        limb.home.copy(place);
        limb.place.copy(place);
        return limb;
      };
      if (isNew) {
        leg.isSwinging = true;
        liftFoot(leg, duration);
        leg.liftoff.subVectors(leg.point, place).applyQuaternion(limbAt().frame.invert());
      }
      leg.isGripping = false;
      if (!leg.isSwinging) return;
      leg.isSwinging = !swingFoot(surface, leg, leg.point, limbAt, {
        dt, cadence: 1 / duration, stance: 0, stepHeight: 0, fastest: PAW_SPEED, settle: SETTLE,
        isAwaited: false, isClearing: false,
      });
      leg.normal.copy(girdle.up);
    },
    /**
     * One tick of a paw off the ground, the one way a leg moves around a leap: on from where it is and how fast it moves,
     * along the smoothest path that meets `goal`, itself travelling at `carry`, in `left` seconds. The goal may change
     * from tick to tick: its way bends, it never jumps. It does not pass under `floor`.
     */
    float(dt: number, i: number, goal: Vector3, carry: Vector3, left: number, floor: number | null): void {
      const leg = feet[i]!;
      leg.isSwinging = true;
      leg.isGripping = false;
      leg.target = null;
      leg.isScheduled = false;
      // the acceleration of a cubic from here to the goal, taken in small steps so it stays true near the end
      const time = Math.max(left, SHORTEST);
      const step = dt / STEPS;
      const off = anchor.copy(leg.point).sub(goal).addScaledVector(carry, dt);
      const drift = ahead.copy(leg.velocity).sub(carry);
      for (let n = 0; n < STEPS; n++) {
        const rest = Math.max(time - n * step, SHORTEST);
        drift.addScaledVector(off, (-6 * step) / (rest * rest)).multiplyScalar(1 / (1 + (4 * step) / rest));
        off.addScaledVector(drift, step);
      }
      leg.point.copy(goal).add(off);
      leg.velocity.copy(drift).add(carry);
      if (floor !== null && leg.point.y < floor) {
        leg.point.y = floor;
        leg.velocity.y = Math.max(0, leg.velocity.y);
      }
      leg.last.copy(leg.point);
    },
    /** a paw off the ground that its body takes along, at `spot` now */
    carry(i: number, spot: Vector3, dt: number): void {
      const leg = feet[i]!;
      leg.isSwinging = true;
      leg.isGripping = false;
      leg.target = null;
      leg.isScheduled = false;
      leg.velocity.subVectors(spot, leg.point).divideScalar(Math.max(dt, 1e-6));
      leg.point.copy(spot);
      leg.last.copy(spot);
    },
    /** a swinging paw goes on from `shown`, where the body has it: its swing was drawn in its joints */
    takeOver(i: number, shown: Vector3): void {
      if (feet[i]!.isSwinging) feet[i]!.point.copy(shown);
    },
    /** a paw moved through the air comes to stand on `spot` */
    set(i: number, spot: Vector3): void {
      const leg = feet[i]!;
      leg.isSwinging = false;
      leg.velocity.set(0, 0, 0);
      leg.point.copy(spot);
      leg.normal.set(0, 1, 0);
    },
  };
}
