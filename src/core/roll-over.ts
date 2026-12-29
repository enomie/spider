/**
 * Turning over from the back by what is so right now: each leg acts by its role, the pushing side strokes in time with
 * the body, and when the body gets no further it lets go and starts again, over the other side every second time.
 * Design: `docs/GETTING_UP.md`.
 */
import type { Limber } from './creature-ragdoll';
import { isFrontPair } from './limb';
import { createPosture, type PostureSense } from './posture';

export interface Muscles {
  drive(angleOf: (leg: number, segment: number) => number, strength: number): void;
  /** how far its back points up, and its side of the even legs: -1..1 */
  lean(): { up: number; side: number };
}

/** angles of one leg, degrees as the definition counts them: coxa, femur, tibia, tarsus */
export type LegAngles = readonly number[];

export interface RollPoses {
  /** legs of the side it rolls over: the rear ones, which may prop it, and the others */
  rearUnder: LegAngles;
  frontUnder: LegAngles;
  /** the other side: the end of a stroke, what it draws back to, and reaching over */
  push: LegAngles;
  back: LegAngles;
  swing: LegAngles;
  /** body weights times a meter per radian */
  strength: number;
  /** seconds a stroke takes at least, and drawing back at most */
  stroke: number;
  draw: number;
  /** seconds without getting further before it lets go */
  patience: number;
}

/** a waist, so that the front body turns first and the abdomen follows; legs that lift further out of the way */
export const WOLF_LIMBER: Limber = { waist: { bend: 25, twist: 30 }, femurMin: -90 };

/** found by search over many lying positions */
const WOLF_ROLL: RollPoses = {
  rearUnder: [28, -90, -18, -73],
  frontUnder: [40, -90, -10, -73],
  push: [-19, 80, -10, 40],
  back: [40, 52, -32, -80],
  swing: [-4, 41, -10, 0],
  strength: 12.4,
  stroke: 0.47,
  draw: 0.54,
  patience: 2.5,
};

const WOLF_PAIRS = 4;
const STAND: LegAngles = [0, 35, -70, -30];
const UPRIGHT = 0.8;
const BRACE = 0.65;
const RELAX = 0.6;
const TRIES = 12;
/** how much further up counts as getting further */
const PROGRESS = 0.05;

export function createRollOver(muscles: Muscles, sense: () => PostureSense, poses: RollPoses = WOLF_ROLL) {
  let posture = createPosture();
  let tries = 0;
  let rest = 0;
  let best = -1;
  let waited = 0;
  let stroke = 0;
  let isPushing = true;
  let last = -1;
  /** the side that was lower to begin with */
  let first: number | undefined;
  return {
    /** call before the ragdoll's update; false once it lies on its belly, or has tried long enough */
    update(dt: number): boolean {
      const { up } = muscles.lean();
      if (up > UPRIGHT) return false;
      if (rest > 0) {
        rest -= dt;
        muscles.drive((_, segment) => STAND[segment]!, 0);
        return true;
      }
      const sensed = sense();
      const reading = posture.read(sensed, dt);
      // every second try goes over the other side
      first ??= reading.rollSide;
      const rollSide = tries % 2 === 0 ? first : -first;
      waited = up > best + PROGRESS ? 0 : waited + dt;
      best = Math.max(best, up);
      if (waited > poses.patience) {
        waited = 0;
        best = -1;
        rest = RELAX;
        posture = createPosture();
        return ++tries < TRIES;
      }
      stroke += dt;
      const isRising = up > last;
      last = up;
      // push while the body follows, draw back while it falls, and push again once it turns
      if (isPushing && stroke > poses.stroke && !isRising) [isPushing, stroke] = [false, 0];
      else if (!isPushing && stroke > 0.15 && (isRising || stroke > poses.draw)) [isPushing, stroke] = [true, 0];
      const isCatching = up > BRACE && isRising;
      muscles.drive((leg, segment) => {
        if (isCatching) return STAND[segment]!;
        const side = leg % 2 === 0 ? 1 : -1;
        if (side === rollSide) return (isFrontPair(Math.floor(leg / 2), WOLF_PAIRS) ? poses.frontUnder : poses.rearUnder)[segment]!;
        // past the upright side the free legs reach over and carry the weight across
        if (up > 0 && !sensed.limbs[leg]?.isTouching) return poses.swing[segment]!;
        return (isPushing ? poses.push : poses.back)[segment]!;
      }, poses.strength);
      return true;
    },
  };
}
