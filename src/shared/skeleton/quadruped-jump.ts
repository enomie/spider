/** What the tiger adds to a jump of the creature core. Seconds and degrees. */
export const QUADRUPED_JUMP = {
  /** seconds of charging until a jump has full power */
  chargeTime: 0.6,
  /** how far long legs let the body down, in stance heights, and how far the nose lifts, radians */
  crouchDepth: 0.28,
  crouchLean: 0.05,
  /** degrees each tail segment comes up while it gathers itself, so the tip clears the ground */
  tailLift: 9,
  /** degrees the back rounds while it gathers itself */
  crouchBend: 12,
  reachTime: 0.18,
  /** seconds after the first forepaw until the other one and the other paws are down */
  secondPawTime: 0.04,
  /** seconds after touching down to the deepest point, at most */
  absorbTime: 0.09,
} as const;
