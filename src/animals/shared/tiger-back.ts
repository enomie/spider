/** How the back of the walking tiger moves. Degrees and meters, estimates to be tuned by eye. */
export const TIGER_BACK = {
  /** the hips: rise over the standing hind leg, roll to the side of the swinging one, turn with the step */
  hips: { rise: 0.022, roll: 5, turn: 4 },
  /** the same at the shoulders, a quarter of a step later */
  shoulders: { bend: 2.5, roll: 4, turn: 3 },
  /** how far a shoulder blade comes up over the back while its leg carries, meters */
  bladeLift: 0.035,
  /** arching of the lower back with the hind legs */
  arch: 2.5,
  /**
   * in a turn the whole spine curves into it: degrees each half of the back bends per degree per second of turning,
   * and the share of that for neck, skull and each tail segment
   */
  curve: { back: 0.3, neck: 0.8, skull: 0.6, tail: 0.35 },
  /**
   * the tail: sway of each segment, and how far each lags behind the one before, radians; `follow` is the share of the
   * bend of the lower back that each of the first `followSegments` carries on
   */
  tail: { sway: 3.5, lag: 0.55, follow: 0.35, followSegments: 3 },
  /**
   * the tail as counterweight, degrees per segment: swung outward per unit of sideways pull (radians of turn times
   * meters per second above walking), raised per meter per second squared of braking
   */
  counter: { swing: 9, brake: 1.6, most: 11, ease: 6 },
  /**
   * standing: the slow wave of the tail (degrees per segment, seconds per wave) and, about every `every` seconds, a
   * twitch of its tip (degrees, seconds long, flicks per second)
   */
  idle: { sway: 4, period: 5.5, twitch: 24, every: 3.2, lasts: 0.55, flicks: 4 },
  /** turning this fast, degrees per second, halves the swing of the back: the legs need their reach then */
  turnCalm: 10,
  /** how fast the back comes to rest and starts moving, per second */
  ease: 4,
} as const;
