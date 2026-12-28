/** How the tiger walks. Estimates, to be tuned by eye. */
import type { GaitDefinition } from '../../shared/creature-definition';

export const TIGER_WALK = {
  gait: {
    swingFraction: 0.3,
    maxStride: 0.6,
    stepHeight: 0.13,
    sprintStride: 0.6,
    sprintStepHeight: 0.13,
    minCadence: 1.5,
  } satisfies GaitDefinition,
  /** share of the cycle at which each paw lifts: hind left, front left, hind right, front right */
  phases: { hindRight: 0, frontRight: 0.25, hindLeft: 0.5, frontLeft: 0.75 },
  /** meters per second */
  speed: 1.1,
  /** meters per second squared */
  acceleration: 2.5,
  /** degrees the lower leg and the toes fold back at the height of a swing */
  /** degrees the digits close around what the tiger climbs: finger tips, and the thumb against them */
  grip: { tips: 55, thumb: 40 },
  swingCurl: { front: { meta: 55, toes: 80 }, hind: { meta: -20, toes: 45 } },
  /** degrees a lower leg tips forward per meter its paw is behind the rest point: the heel comes off the ground */
  heelLift: 90,
  /** degrees a shoulder blade turns and meters it slides per meter its paw is behind the rest point */
  blade: { turn: 30, slide: 0.06 },
} as const;
