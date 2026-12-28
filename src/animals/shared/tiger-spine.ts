/** How the tiger's spine chain gives way to obstacles. */
export const TIGER_SPINE = {
  /** most a joint turns out of an obstacle, radians per second */
  turnRate: 8,
  /** how fast a joint returns to its rest once nothing is in the way, per second */
  relax: 3,
  /** how far off a surface the chain keeps, by body part, meters */
  margin: { head: 0, neck: 0, tail: 0.08 },
};
