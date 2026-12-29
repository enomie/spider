/**
 * Standing up from the belly by the legs alone: the muscles of a ragdoll draw the feet in under the knees, then stretch
 * into the angles the movement stands with, carrying the body up. The muscles are soft, since strong ones throw a light
 * body into the air; where a joint gives under the load, they aim further until it gets there.
 */
import { MathUtils } from 'three';
import type { Muscles } from './roll-over';

/** femur and the joints below it with the feet drawn in: knees high, feet close to the body */
const GATHERED = [45, -90, -36];
/** seconds to draw the feet in, to push up, and to hold while the joints settle */
const GATHER = 0.5;
const PUSH = 0.8;
/** how long it holds at least once up, and at most while a joint still gives */
const SETTLE = 0.3;
const HOLD = 2.5;
/** body weights times a meter per radian */
const STRENGTH = 0.5;
/** how fast an aim moves past a target that is not reached, and how far at most, degrees */
const CORRECTION = 1.5;
const MOST_CORRECTION = 30;

/** how far a bending joint may be off, degrees, and how level the back, for it to count as standing */
const [NEAR, LEVEL] = [20, 0.9];

/** whether what was pushed up stands: the back level and every bending joint near its angle; the hips may be off */
export const hasStoodUp = (muscles: Muscles & { angles(): number[][] }, standing: readonly (readonly number[])[]): boolean =>
  muscles.lean().up > LEVEL && muscles.angles().every((leg, i) => leg.every((angle, j) => j === 0 || Math.abs(angle - standing[i]![j]!) < NEAR));

/** `standing` holds the angle of each segment of each leg as the movement stands */
export function createStandUp(muscles: Muscles & { angles(): number[][] }, standing: readonly (readonly number[])[]) {
  const lying = muscles.angles();
  const lean = muscles.lean();
  /** tilted, the legs of the raised side reach for the ground: drawn in, they would let it tip on over; 0 for the even legs */
  const raised = lean.up < LEVEL ? (lean.side > 0 ? 0 : 1) : undefined;
  const past = standing.map((leg) => leg.map(() => 0));
  let time = 0;
  return {
    /** call before the ragdoll's update; false once it has done what it can */
    update(dt: number): boolean {
      time += dt;
      const drawn = MathUtils.smoothstep(time / GATHER, 0, 1);
      const share = MathUtils.smoothstep((time - GATHER) / PUSH, 0, 1);
      if (share === 1) {
        muscles.angles().forEach((leg, i) =>
          leg.forEach((angle, j) => {
            past[i]![j] = MathUtils.clamp(past[i]![j]! + (standing[i]![j]! - angle) * CORRECTION * dt, -MOST_CORRECTION, MOST_CORRECTION);
          }),
        );
      }
      muscles.drive((leg, segment) => {
        const to = standing[leg]![segment]!;
        const gathered = segment === 0 ? to : GATHERED[segment - 1]!;
        const aim = time < GATHER ? MathUtils.lerp(lying[leg]![segment]!, gathered, drawn) : MathUtils.lerp(gathered, to, share);
        return (leg % 2 === raised ? to : aim) + past[leg]![segment]!;
      }, STRENGTH);
      return time < GATHER + PUSH + SETTLE || (time < GATHER + PUSH + HOLD && !hasStoodUp(muscles, standing));
    },
  };
}
