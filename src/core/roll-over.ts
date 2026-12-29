/**
 * Turning over from the back by the legs alone. A try has four phases: the legs of the side it rolls over get out of the
 * way, the other side pushes, swings over, and the legs caught underneath come out. A try that does not get there is
 * followed by the next movement, over either side in turn, after letting the legs come free.
 */
import type { Limber } from './creature-ragdoll';

/** angles of one leg, degrees as the definition counts them: coxa, femur, tibia, tarsus */
type LegAngles = readonly [number, number, number, number];

export interface RollPhase {
  name: 'clear' | 'push' | 'swing' | 'free';
  /** of the side it rolls over, and of the pushing side */
  under: LegAngles;
  over: LegAngles;
  /**
   * The pushing side builds up momentum in time with the body: it pushes while the body tips on and draws back to this
   * while it falls back.
   */
  back?: LegAngles;
  /** seconds it takes at least, and at most before it gives up */
  least: number;
  most: number;
  /** how far the back has to point up to go on, -1..1; left out: time alone */
  until?: number;
}

export interface RollPattern {
  phases: readonly RollPhase[];
  /** body weights times a meter per radian */
  strength: number;
}

const STAND: LegAngles = [0, 35, -70, -30];
/** of the side it rolls over, drawn in while the other side pushes */
const UNDER: LegAngles = [26, -90, -18, -73];

/** a waist, so that the front body turns first and the abdomen follows; legs that lift further out of the way */
export const WOLF_LIMBER: Limber = { waist: { bend: 25, twist: 30 }, femurMin: -90 };

const WOLF_ROLL: RollPattern = {
  phases: [
    { name: 'clear', under: UNDER, over: [0, 30, -10, 0], least: 0.5, most: 0.5 },
    { name: 'push', under: UNDER, over: [8, 80, -10, 40], back: [38, 52, -69, -80], least: 0.2, most: 7, until: -0.2 },
    { name: 'swing', under: [25, -90, -10, 18], over: [-4, 9, -10, 0], least: 0.2, most: 2.5, until: 0.5 },
    { name: 'free', under: STAND, over: STAND, least: 1.5, most: 1.5 },
  ],
  strength: 8,
};

/** found for the starts the first one fails at */
const WOLF_SECOND_ROLL: RollPattern = {
  phases: [
    { name: 'clear', under: [-34.84, -12.13, -67.18, 35.59], over: [0, 30, -10, 0], least: 0.5, most: 0.5 },
    { name: 'push', under: [-34.84, -12.13, -67.18, 35.59], over: [-3.26, -41.27, -69.28, -71.16], back: [-13.34, -1.37, -98.06, -31.55], least: 0.2, most: 6, until: -0.09 },
    { name: 'swing', under: [11.56, 28.74, -115.79, -41.52], over: [12.55, -67.36, -80.03, -33.91], least: 0.2, most: 2.5, until: 0.5 },
    { name: 'free', under: [0, 35, -70, -30], over: [0, 35, -70, -30], least: 1.5, most: 1.5 },
  ],
  strength: 18.67,
};

/** the first one, but near the tipping point the upper legs go over to the other side, taking the weight with them */
const WOLF_ROLL_ACROSS: RollPattern = {
  ...WOLF_ROLL,
  phases: WOLF_ROLL.phases.map((phase) => (phase.name === 'swing' ? { ...phase, over: [-40, -90, -10, 0] as const } : phase)),
};

/** the movements a wolf spider tries, in this order */
export const WOLF_ROLLS: readonly RollPattern[] = [WOLF_ROLL, WOLF_SECOND_ROLL, WOLF_ROLL_ACROSS];

/** how far its back has to point up to count as on its belly, 1 is level */
const UPRIGHT = 0.8;
/** from how far up, still tipping on, the legs reach for the ground to catch the body, as before a landing */
const BRACE = 0.65;
/** seconds the muscles let go after a try that failed */
const RELAX = 0.6;
/** times it goes through all movements on both sides before it gives up */
const ROUNDS = 2;
/** slower than this, a second, and the body counts as lying still */
const STILL = 0.05;

export interface Muscles {
  drive(angleOf: (leg: number, segment: number) => number, strength: number): void;
  /** how far its back points up, and its side of the even legs: -1..1 */
  lean(): { up: number; side: number };
}

export function createRollOver(muscles: Muscles, patterns: readonly RollPattern[] = WOLF_ROLLS) {
  let index = 0;
  let time = 0;
  let tries = 0;
  let rest = 0;
  let last = -1;
  let isTipping = true;
  /** the side that was lower to begin with */
  let lower: number | undefined;
  return {
    /** call before the ragdoll's update; false once it lies on its belly, or has tried long enough */
    update(dt: number): boolean {
      const { up, side } = muscles.lean();
      // on its belly, whatever the movement was about to do
      if (up > UPRIGHT) return false;
      // downhill first
      lower ??= side > 0 ? 1 : 0;
      if (rest > 0) {
        rest -= dt;
        muscles.drive((_, segment) => STAND[segment]!, 0);
        return true;
      }
      // each movement over the lower side, then over the other
      const { phases, strength } = patterns[Math.floor(tries / 2) % patterns.length]!;
      const under = (lower + tries) % 2;
      const phase = phases[index]!;
      time += dt;
      // a body at rest counts as tipping, so that the first stroke starts
      isTipping = Math.abs(up - last) > STILL * dt ? up > last : true;
      last = up;
      const isOn = time >= phase.least && (phase.until === undefined || up > phase.until);
      const isStuck = !isOn && time >= phase.most;
      if (isOn || isStuck) {
        time = 0;
        index++;
        if (isStuck || index === phases.length) {
          index = 0;
          rest = RELAX;
          return ++tries < patterns.length * 2 * ROUNDS;
        }
      }
      if (up > BRACE && isTipping) {
        muscles.drive((_, segment) => STAND[segment]!, strength);
        return true;
      }
      const now = phases[index]!;
      const over = isTipping ? now.over : (now.back ?? now.over);
      muscles.drive((leg, segment) => (leg % 2 === under ? now.under : over)[segment]!, strength);
      return true;
    },
  };
}
