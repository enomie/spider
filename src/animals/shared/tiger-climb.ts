/** How the tiger climbs a trunk. Meters, seconds and radians; estimates, to be tuned by eye. */
export const TIGER_CLIMB = {
  /** a surface that stays this level across is a wall, not a trunk: probe to the side and leeway, and the radius it counts as */
  wall: { probe: 0.35, leeway: 0.04, radius: 20, spread: 1.4 },
  /** heights over the ground at which something bars the way; the highest step it takes onto at once; drop it hops down */
  way: { heights: [0.55, 0.95], side: 0.16, ahead: 0.65, onto: 1.6, drop: 0.6 },
  /** how far past an edge its hips end up, and the hop there */
  over: { distance: 1.15 },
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
  up: 0.7,
  down: 1.3,
  slip: 0.12,
  /** height gained in one bound */
  stride: 0.4,
  /** paws against the hips, up the trunk */
  along: { front: 1.19, hind: 0.05 },
  /** how far round the trunk a paw reaches: meters along the bark, and at most this angle */
  hug: { front: 0.6, hind: 0.3, most: 1.3 },
  /** degrees the lower leg and the toes fold against their rest */
  fold: { front: { meta: 15, toes: 0 }, hind: { meta: 0, toes: 0 } },
  /** share of a bound a pair of paws is off the bark, and when it lifts */
  swing: { from: { hindLeft: 0, frontLeft: 0.25, hindRight: 0.5, frontRight: 0.75 }, share: 0.24, clear: 0.08 },
  /** hips over the ground when it grips a wall it walked into */
  wallGrip: 0.5,
  /**
   * over an edge one paw after the other: the order, and how long each part takes. A top no higher than `direct` is
   * taken from the ground, a higher wall is climbed until the top is `within` of the hips
   */
  step: { order: ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'], mount: 0.7, rear: 0.6, over: 0.8, down: 1.1, clear: 0.1, direct: 1.5, within: 1.8, lean: 50 },
  /** duration and extra height of the leap at the trunk, of stepping down, and of jumping off */
  mount: { time: 0.45, arc: 0.3 },
  dismount: { time: 0.4, arc: 0.05 },
  leapOff: { time: 0.6, arc: 0.5, distance: 2.4 },
  /** how far from the bark it stands after stepping down, hips to wood */
  stepBack: 1.5,
} as const;
