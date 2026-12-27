/**
 * Walk, trot and rotary gallop of the tiger, blended by one number: 0 walk, 1 trot, 2 gallop. Estimates, to be tuned
 * by eye. A paw lifts when the cycle reaches its phase; the phases are written so that blending takes the short way.
 */
import { TIGER_WALK } from './tiger-walk';

export const TIGER_GAITS = [
  { phases: TIGER_WALK.phases, swingFraction: TIGER_WALK.gait.swingFraction, stepHeight: TIGER_WALK.gait.stepHeight, cadence: 1.2 },
  // diagonal pairs together, short moments with no paw down
  { phases: { hindRight: 0, frontRight: 0.5, hindLeft: 0.5, frontLeft: 1 }, swingFraction: 0.58, stepHeight: 0.18, cadence: 1.9 },
  // hind right, hind left, front left, front right
  { phases: { hindRight: 0, frontRight: 0.57, hindLeft: 0.1, frontLeft: 1.45 }, swingFraction: 0.72, stepHeight: 0.28, cadence: 2.4 },
] as const;

export const TIGER_RUN = {
  /** meters per second when running, unless set otherwise */
  speed: 6,
  /** meters per second squared */
  acceleration: 2.5,
  /** speeds over which walk turns into trot and trot into gallop, meters per second */
  toTrot: [1.4, 2.4],
  toGallop: [3.4, 4.8],
  /** how far behind its rest point a paw may be left in trot and gallop before the body waits, meters */
  maxLag: [0.45, 0.7],
  /** rise of the body in the moments with no paw down, meters, and the point of the cycle of the highest one */
  bounce: { trot: 0.035, trotAt: 0.04, gallop: 0.09, gallopAt: 0.645 },
  /** degrees the gallop rounds the back when the legs gather and hollows it when they stretch */
  flex: { lowerBack: 22, chest: 12, pelvis: 13 },
} as const;
