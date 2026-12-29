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
  /** seconds the forepaws are up before the hind legs leave the ground, and how far the trunk rears, radians */
  pushTime: 0.18,
  rearUp: 0.45,
  /** most the hips move while the hind paws are still down, meters */
  drive: 0.8,
  /** nose down on landing on a floor, radians, taken on over the last seconds of the flight */
  landPitch: 0.4,
  reachTime: 0.18,
  /** seconds after the first forepaw until the other one and the hind paws are down */
  secondPawTime: 0.04,
  hindTime: 0.15,
  /** seconds after touching down to the deepest point, at most */
  absorbTime: 0.09,
} as const;
