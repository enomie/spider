/** How the chimpanzee moves. Meters, seconds and degrees. All estimates, to be tuned by eye. */
import type { AnimalMotion } from './animal-motion';
import { QUADRUPED_BACK } from './quadruped-back';
import { QUADRUPED_JUMP } from './quadruped-jump';
import { QUADRUPED_SPINE } from './quadruped-spine';
import { QUADRUPED_IDLE } from './quadruped-idle';

/** an ape walks in diagonal sequence: a hind foot, then the hand across from it */
const WALK = { hindLeft: 0, frontRight: 0.25, hindRight: 0.5, frontLeft: 0.75 };
const TROT = { hindLeft: 0, frontRight: 0, hindRight: 0.5, frontLeft: 0.5 };

export const CHIMPANZEE_MOTION: AnimalMotion = {
  walk: {
    gait: { swingFraction: 0.3, maxStride: 0.45, stepHeight: 0.09, sprintStride: 0.5, sprintStepHeight: 0.12, minCadence: 1.2 },
    phases: WALK,
    speed: 0.9,
    acceleration: 2,
    grip: { tips: 45, thumb: 30 },
  },
  gaits: [
    { phases: WALK, swingFraction: 0.3, stepHeight: 0.09 },
    { phases: TROT, swingFraction: 0.45, stepHeight: 0.11 },
    { phases: TROT, swingFraction: 0.5, stepHeight: 0.12 },
  ],
  run: {
    speed: 3,
    acceleration: 5,
    toTrot: [1.2, 1.8],
    toGallop: [6, 7],
    shift: 3,
    bounce: { trot: 0.02, trotAt: 0.25, gallop: 0, gallopAt: 0 },
    flex: { lowerBack: 0, chest: 0, pelvis: 0 },
  },
  back: {
    ...QUADRUPED_BACK,
    // a rolling, swaying walk
    hips: { rise: 0.012, roll: 6, turn: 6 },
    shoulders: { bend: 2, roll: 5, turn: 5 },
    arch: 0,
    tail: { sway: 0, lag: 0, follow: 0, followSegments: 0 },
  },
  mover: {
    stance: 0.92,
    squat: 0.03,
    // chest close to the wood, knees wide
    climbClearance: 0.22,
    climbSprawl: 0.85,
    turnRate: 150,
    rounding: 0.35,
    stepOver: 0.35,
    spineBend: 25,
    turnSpread: { front: 0.12, rear: 0.12, still: 1, fullSpeed: 1 },
    embrace: { ahead: 0.08, width: 0.12 },
    climb: { time: 0.12, boundTime: 0.1, slack: 0.08 },
    climbSpeed: 1.6,
    climbSprintSpeed: 2.6,
    jumpSpeed: 4.5,
    sprintJumpSpeed: 6,
    maxStride: 0.45,
    isWaitingForNeighbors: true,
    fallAfter: 0.15,
    limpSpeed: 9,
  },
  idle: QUADRUPED_IDLE,
  jump: QUADRUPED_JUMP,
  spine: QUADRUPED_SPINE,
};
