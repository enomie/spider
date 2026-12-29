/**
 * Coming down limb by limb, for any body with legs: which limbs have arrived as the body meets the ground, and where the
 * gait is after that. The others swing on to their footholds; none is placed.
 */

/** the limbs within `reach` meters of the ground, at least the lowest; `gaps` is each limb's height over it */
export function findArrivedLimbs(gaps: readonly number[], reach: number): number[] {
  const lowest = Math.min(...gaps);
  return gaps.flatMap((gap, i) => (gap <= Math.max(reach, lowest) ? [i] : []));
}

/** the next gait cycle at which the limb of `phase` has just touched down */
export const cycleAtTouchDown = (cycle: number, phase: number, swingFraction: number): number =>
  Math.ceil(cycle - phase - swingFraction) + phase + swingFraction;
