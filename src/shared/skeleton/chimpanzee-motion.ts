/** How the chimpanzee moves. Meters, seconds and degrees. All estimates, to be tuned by eye. */
import type { AnimalMotion } from './animal-motion';
import { QUADRUPED_BACK } from './quadruped-back';
import { QUADRUPED_FOOTFALLS } from './quadruped-footfalls';
import { QUADRUPED_JUMP } from './quadruped-jump';
import { QUADRUPED_SPINE } from './quadruped-spine';
import { QUADRUPED_IDLE } from './quadruped-idle';


export const CHIMPANZEE_MOTION: AnimalMotion = {
  rearsTo: 70,
  posture: { neck1: 55, neck2: 50, skull: -8, upperArm: -94, forearm: -84, metacarpus: -88, frontToes: -90, fingers: -105, fingersMiddle: -130, fingerTips: -150, metatarsus: -24, handRoll: -90 },
  duck: { depth: 0.3, neck: 30, speed: 0.5, stride: 0.7, rate: 2.5 },
  walk: {
    gait: { swingFraction: 0.3, maxStride: 0.45, stepHeight: 0.09, sprintStride: 0.5, sprintStepHeight: 0.12, minCadence: 1.2 },
    speed: 0.9,
    acceleration: 2,
    grip: { tips: 45, thumb: 30 },
  },
  gaits: [
    { swingFraction: 0.3, stepHeight: 0.09 },
    { swingFraction: 0.45, stepHeight: 0.11 },
    { swingFraction: 0.65, stepHeight: 0.12, maxStride: 0.5, hind: { reach: 1.45, stepHeight: 0.13 } },
  ],
  run: {
    speed: 3,
    acceleration: 5,
    toTrot: [1.2, 1.8],
    toGallop: [2.2, 2.8],
    shift: 3,
    bounce: { trot: 0.02, trotAt: 0.04, gallop: 0.06, gallopAt: 0.645 },
    flex: { lowerBack: 18, chest: 10, pelvis: 11 },
  },
  footfalls: QUADRUPED_FOOTFALLS,
  back: {
    ...QUADRUPED_BACK,
    // a rolling, swaying walk
    hips: { rise: 0.012, roll: 6, turn: 6 },
    shoulders: { bend: 2, roll: 5, turn: 5 },
    arch: 0,
    tail: { sway: 0, lag: 0, follow: 0, followSegments: 0 },
  },
  mover: {
    planFrom: 2,
    isClimbingByHolds: true,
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
    climb: { time: 0.12, boundTime: 0.1 },
    climbSpeed: 1.6,
    climbSprintSpeed: 2.6,
    jumpSpeed: 4.5,
    sprintJumpSpeed: 6,
    maxStride: 0.45,
    fallAfter: 0.15,
    limpSpeed: 9,
  },
  idle: QUADRUPED_IDLE,
  jump: QUADRUPED_JUMP,
  spine: QUADRUPED_SPINE,
};
