/**
 * The humanoid on all fours: the same bones as standing, in another stance, moved as the chimpanzee moves. The upright
 * gait alone is its own. Angles and values are estimates, to be tuned by eye.
 */
import type { AnimalMotion } from './animal-motion';
import { CHIMPANZEE_MOTION } from './chimpanzee-motion';
import { HUMANOID } from './humanoid';
import type { SkeletonDefinition } from './skeleton-definition';

/** where each bone points standing on all fours, degrees from straight ahead, up positive */
const STANCE: Readonly<Partial<Record<string, number>>> = {
  pelvis: 4,
  lowerBack: 2,
  chest: 0,
  neck1: 40,
  neck2: 40,
  upperArm: -96,
  forearm: -84,
  metacarpus: -60,
  frontToes: 0,
  thigh: -82,
  shank: -158,
  metatarsus: -50,
};

/** its joint ranges count from the upright pose: whoever moves it gives the locomotion that skeleton as its anatomy */
export const HUMANOID_ON_ALL_FOURS: SkeletonDefinition = {
  rootHeight: 0.68,
  segments: HUMANOID.segments.map((segment) => {
    // the palm lies down, the fingers flat ahead of it
    const isFinger = /^(front(Digit|Middle|Tips)\d|thumb)/.test(segment.name);
    const direction = isFinger ? 0 : STANCE[segment.name];
    return direction === undefined ? segment : { ...segment, direction };
  }),
};

export const HUMANOID_ALL_FOURS_MOTION: AnimalMotion = {
  ...CHIMPANZEE_MOTION,
  rearsTo: 82,
  // as an adult stands: back straight, head level, arms hanging, elbows barely bent
  posture: { pelvis: 90, lowerBack: 92, chest: 90, neck1: 85, neck2: 85, skull: 90, upperArm: -90, forearm: -84, metacarpus: -88, frontToes: -90, fingers: -100, fingersMiddle: -118, fingerTips: -132, metatarsus: -26, handRoll: -90 },
  twoLegs: { stands: 0.997, speed: 1.35, run: 7, stride: 0.93, runSwing: 0.76, runStride: 0.9, runLift: 0.3 },
  mover: { ...CHIMPANZEE_MOTION.mover, stance: 0.94, climbStance: 0.7, turnRate: 100 },
};
