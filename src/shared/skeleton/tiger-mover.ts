/**
 * How the tiger moves over floors, walls, trunks and ceilings. Meters, seconds and degrees.
 */
export const TIGER_MOVER = {
  /** height of the body path over the surface, as a share of the hip height of the skeleton */
  stance: 0.8,
  /** how much lower than the path the legs carry the trunk: bent legs have room to reach */
  squat: 0.1,
  /** climbing it presses itself to the surface, its legs a little out */
  climbClearance: 0.42,
  climbSprawl: 0.35,
  /** degrees per second */
  turnRate: 140,
  /** radius of the turn from one surface up onto another: large enough that the head stays clear of a wall */
  rounding: 0.35,
  /** lower than this it steps over or onto, higher it climbs */
  stepOver: 0.36,
  /** how far shoulders may pitch against hips at each joint of the back, degrees */
  spineBend: 30,
  /** the forepaws lead a curve, the hindquarters stay narrow; it braces itself out the faster it runs */
  turnSpread: { front: 0.22, rear: 0.11, still: 0.35, fullSpeed: 1.4 },
  /** on a steep surface the forelegs reach this much further up and out around it */
  embrace: { ahead: 0.08, width: 0.16 },
  /** climbing like a cat: a paw at a time, a pair when sprinting; seconds of a swing */
  climb: { time: 0.17, boundTime: 0.16, slack: 0.08 },
  /** fastest it climbs, walking and sprinting, meters per second: a paw at a time takes its time */
  climbSpeed: 1.45,
  climbSprintSpeed: 2.3,
  jumpSpeed: 6,
  sprintJumpSpeed: 8,
  /** longest way over a planted paw, walking and galloping */
  maxStride: 0.6,
  isWaitingForNeighbors: true,
  /** seconds without a surface under shoulders and hips before it falls */
  fallAfter: 0.15,
  limpSpeed: 9,
} as const;
