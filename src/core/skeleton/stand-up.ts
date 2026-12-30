/**
 * Rearing up on the hind legs and coming down again, standing, the same for every backboned animal. Going up, the weight
 * goes back over the hind paws first, then the forepaws leave the ground and the trunk rises; coming down, the forepaws
 * reach for the ground ahead and carry from the moment they are on it.
 */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from '../surface';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';
import type { GaitState } from './gait-state';

/** how quickly it swings into the new posture, per second: a damped swing without overshoot */
const EAGER = 2.8;
/** of the way up, where the forepaws leave the ground */
export const LIFTS = 0.2;
/** this near the ground it is down again, and this near the top up */
const DOWN = 0.005;
/** how far below and ahead of its shoulder a forepaw hangs, in lengths of the arm: nearly stretched, never folded up */
const HANG = [0.85, 0.06] as const;
/** of the way up, where the arms hang */
export const HUNG = 0.85;

export interface StandUpOptions {
  footwork: ReturnType<typeof createFootwork>;
  surface: Surface;
  height: number;
  state: GaitState;
  /** where the hip and shoulder joints are, midway, with the trunk `upright` far up */
  trunk(front: Girdle, rear: Girdle, upright: number): { hips: Vector3; shoulders: Vector3 };
}

export function createStandUp({ footwork, surface, height, state, trunk }: StandUpOptions) {
  let speed = 0;
  let isWanted = false;
  /** from its shoulder to where a forepaw stands: left, up, ahead, as the body faces */
  const reach = footwork.feet.map(() => new Vector3());
  /** forepaws it has taken off the ground */
  const isCarried = footwork.feet.map(() => false);
  let isMeasured = false;
  const shoulder = new Vector3();
  const hanging = new Vector3();
  const swung = new Vector3();
  const side = new Vector3();
  const stands = new Vector3();

  /** the shoulder joint of this forepaw with the trunk `upright` far up, into `shoulder` */
  const shoulderOf = (i: number, front: Girdle, rear: Girdle, upright: number): void => {
    side.crossVectors(front.up, front.forward);
    shoulder.copy(trunk(front, rear, upright).shoulders).addScaledVector(side, footwork.feet[i]!.definition.mount.x);
  };
  const toWorld = (local: Vector3, front: Girdle, out: Vector3): Vector3 =>
    out.set(0, 0, 0).addScaledVector(side, local.x).addScaledVector(front.up, local.y).addScaledVector(front.forward, local.z);
  /** notes where a forepaw stands from its shoulder, to swing from and back to */
  const measure = (i: number, front: Girdle, rear: Girdle, upright = Math.min(state.upright, LIFTS)): void => {
    shoulderOf(i, front, rear, upright);
    stands.subVectors(footwork.feet[i]!.point, shoulder);
    reach[i]!.set(stands.dot(side), stands.dot(front.up), stands.dot(front.forward));
  };

  return {
    set isWanted(value: boolean) {
      isWanted = value;
    },
    get isWanted() {
      return isWanted;
    },
    /**
     * As one that already stands, its trunk `elevation` radians up, taking over from the upright gait: reared up as far as
     * that is, its paws still where they stood.
     */
    startUp(front: Girdle, rear: Girdle, elevation: number): void {
      footwork.feet.forEach((foot, i) => {
        if (!foot.definition.isFront) return;
        measure(i, front, rear);
        // they are off the ground already
        isCarried[i] = true;
      });
      isMeasured = true;
      isWanted = true;
      let [low, high] = [LIFTS, 1];
      for (let i = 0; i < 12; i++) {
        const middle = (low + high) / 2;
        const { hips, shoulders } = trunk(front, rear, middle);
        if (Math.asin((shoulders.y - hips.y) / shoulders.distanceTo(hips)) < elevation) low = middle;
        else high = middle;
      }
      state.upright = high;
    },
    /** advances `dt` toward upright or, where it `mayRise` not or does not want to, down on all fours */
    step(dt: number, front: Girdle, rear: Girdle, mayRise: boolean): void {
      const target = Number(isWanted && mayRise);
      if (!target && state.upright === 0 && isMeasured) {
        footwork.feet.forEach((foot, i) => foot.definition.isFront && !foot.isSwinging && measure(i, front, rear));
        return;
      }
      const before = state.upright;
      speed += (EAGER * EAGER * (target - before) - 2 * EAGER * speed) * dt;
      state.upright = MathUtils.clamp(before + speed * dt, 0, 1);
      if (!target && state.upright < DOWN) [state.upright, speed] = [0, 0];
      if (target && state.upright > 1 - DOWN) [state.upright, speed] = [1, 0];
      // how far the arms have swung down to hang
      const hung = MathUtils.smoothstep(state.upright, LIFTS, HUNG);
      footwork.feet.forEach((foot, i) => {
        const { isFront, length, rest } = foot.definition;
        if (!isFront) return;
        if (state.upright <= LIFTS) {
          if (!isCarried[i]) {
            if (!foot.isSwinging) measure(i, front, rear);
            return;
          }
          // back on the ground it carries again
          shoulderOf(i, front, rear, state.upright);
          toWorld(reach[i]!, front, swung).add(shoulder);
          swung.y = (surface.groundBelow(swung, height, height * 2) ?? swung.y - rest.height) + rest.height;
          footwork.set(i, swung);
          isCarried[i] = false;
          return;
        }
        // taken off the ground mid step or not, it goes on from where it is
        if (!isCarried[i]) measure(i, front, rear, state.upright);
        shoulderOf(i, front, rear, state.upright);
        // a hand in the air goes with its shoulder: it swings about it between the ground and hanging, never folding up
        toWorld(reach[i]!, front, stands);
        hanging.set(0, 0, 0).addScaledVector(front.up, -length * HANG[0]).addScaledVector(front.forward, length * HANG[1]);
        const far = MathUtils.lerp(stands.length(), hanging.length(), hung);
        swung.copy(stands).normalize().lerp(hanging.normalize(), hung).setLength(far).add(shoulder);
        const ground = surface.groundBelow(swung, height, height * 2);
        if (ground !== null) swung.y = Math.max(swung.y, ground + rest.height);
        footwork.carry(i, swung, dt);
        isCarried[i] = true;
      });
      isMeasured = true;
    },
  };
}
