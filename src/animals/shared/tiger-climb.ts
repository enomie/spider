/** How the tiger climbs a trunk. Meters, seconds and radians; estimates, to be tuned by eye. */
export const TIGER_CLIMB = {
  /** trunks it can grip: radius, and how much the surface may lean away from upright (normal's vertical part) */
  radius: [0.18, 0.9],
  lean: 0.45,
  /** farthest it leaps at a trunk from, ground distance to the wood */
  reach: 3.5,
  /** height of the hips over the ground after the leap: lowest and highest */
  grip: [0.9, 2.2],
  /** how far the middle of the body is off the bark */
  standoff: 0.48,
  /** climbing up, sliding down on purpose, and slipping while it only holds; meters per second */
  up: 1,
  down: 1.3,
  slip: 0.12,
  /** height gained in one bound */
  stride: 0.5,
  /** paws against the hips, up the trunk */
  along: { front: 1.19, hind: 0.05 },
  /** how far round the trunk a paw reaches: meters along the bark, and at most this angle */
  hug: { front: 0.6, hind: 0.3, most: 1.3 },
  /** degrees the lower leg and the toes fold against their rest */
  fold: { front: { meta: 15, toes: 0 }, hind: { meta: 0, toes: 0 } },
  /** share of a bound a pair of paws is off the bark, and when it lifts */
  swing: { hindFrom: 0.05, frontFrom: 0.55, share: 0.35, clear: 0.08 },
  /** duration and extra height of the leap at the trunk, of stepping down, and of jumping off */
  mount: { time: 0.45, arc: 0.3 },
  dismount: { time: 0.4, arc: 0.05 },
  leapOff: { time: 0.6, arc: 0.5, distance: 2.4 },
  /** how far from the bark it stands after stepping down, hips to wood */
  stepBack: 1.5,
} as const;
