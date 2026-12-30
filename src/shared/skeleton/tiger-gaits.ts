/**
 * Walk, trot and rotary gallop of the tiger, blended by one number: 0 walk, 1 trot, 2 gallop. Estimates, to be tuned
 * by eye. When each paw lifts follows `legPhase`.
 */
import { TIGER_WALK } from './tiger-walk';

export const TIGER_GAITS = [
  { swingFraction: TIGER_WALK.gait.swingFraction, stepHeight: TIGER_WALK.gait.stepHeight },
  { swingFraction: 0.58, stepHeight: 0.18, maxStride: 0.45 },
  { swingFraction: 0.65, stepHeight: 0.28, maxStride: 0.45, hind: { reach: 1.45, stepHeight: 0.24 } },
] as const;

export const TIGER_RUN = {
  /** meters per second when running, unless set otherwise */
  speed: 6,
  /** meters per second squared */
  acceleration: 5,
  /** speeds over which walk turns into trot and trot into gallop, meters per second */
  toTrot: [1.4, 2.4],
  toGallop: [3.4, 4.8],
  /** fastest change from one gait to the next, gaits per second */
  shift: 1.5,
  /** rise of the body in the moments with no paw down, meters, and the point of the cycle of the highest one */
  bounce: { trot: 0.035, trotAt: 0.04, gallop: 0.09, gallopAt: 0.645 },
  /** degrees the gallop rounds the back when the legs gather and hollows it when they stretch */
  flex: { lowerBack: 22, chest: 12, pelvis: 13 },
} as const;
