/**
 * When each paw lifts in the faster gaits, as shares of the cycle, in the order front left, front right, hind left,
 * hind right. Walking follows `legPhase`. Trot: the diagonal pairs together. Gallop: the hind paws push off one right
 * after the other, then the forepaws.
 */
export const QUADRUPED_FOOTFALLS = [
  [0.5, 0, 0, 0.5],
  [0.5, 0.62, 0, 0.12],
] as const;
