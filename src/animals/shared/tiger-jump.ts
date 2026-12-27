/** How the tiger jumps and lands. Meters, seconds and degrees; estimates, to be tuned by eye. */
export const TIGER_JUMP = {
  /** seconds of charging until a jump has full power */
  chargeTime: 0.35,
  /** fastest take-off without and with full power, meters per second */
  speed: [4.5, 7.5],
  /** share of the running speed that adds to the take-off */
  runUp: 0.4,
  /** how far it jumps with nothing aimed at */
  unaimed: 3,
  /** shortest and longest jump over ground, and the highest step up */
  distance: [0.8, 7],
  climb: 1.8,
  /** how far the flight keeps the middle of the body from anything */
  clearance: 0.4,
  /** how deep it crouches at full power */
  crouch: 0.2,
  /** the legs stretching before the body leaves the ground */
  push: { time: 0.12, ahead: 0.25, up: 0.08 },
  /** paws in the air against their rest place: ahead and up */
  air: { front: [0.4, 0.3], hindTrail: [-0.35, 0.2], hindTuck: [0.25, 0.32] },
  /** shares of the flight at which the paws touch down */
  touch: { front: 0.9, hind: 1 },
  /** dip after landing per meter per second of falling speed, the deepest one, and how long it lasts */
  absorb: { perSpeed: 0.055, most: 0.3, time: 0.5 },
  /** degrees the back rounds: per unit of crouch, and per meter of dip */
  bend: { crouch: 14, dip: 60 },
  /** most the body pitches along its flight */
  pitch: 30,
} as const;
