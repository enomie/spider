/** How the tiger's spine chain gives way to obstacles. */
export const QUADRUPED_SPINE = {
  /** most a joint turns out of an obstacle, radians per second */
  turnRate: 8,
  /** how fast a joint returns to its rest once nothing is in the way, per second */
  relax: 3,
  /** how far off a surface the chain keeps, by body part, meters */
  margin: { head: 0, neck: 0, tail: 0.08 },
  /**
   * parts with weight: how fast a joint swings to its pose, from the first to the last one (radians per second), how
   * much of the swing dies (1: no overshoot), how far gravity pulls each joint (radians) and most it lags behind
   */
  spring: { tail: { root: 26, tip: 11, damping: 0.4, droop: 0.02, most: 0.6 } },
};
