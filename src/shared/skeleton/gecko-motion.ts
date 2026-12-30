/**
 * How the gecko moves. It moves magnified (see `core/magnified.ts`): lengths, speeds and accelerations here are
 * `GECKO_MAGNIFIED` times those in the world. All estimates, to be tuned by eye.
 */
import type { AnimalMotion } from './animal-motion';
import { QUADRUPED_BACK } from './quadruped-back';
import { QUADRUPED_FOOTFALLS } from './quadruped-footfalls';
import { QUADRUPED_JUMP } from './quadruped-jump';
import { QUADRUPED_SPINE } from './quadruped-spine';
import { QUADRUPED_IDLE } from './quadruped-idle';

export const GECKO_MAGNIFIED = 10;

const TROT = { swingFraction: 0.4, stepHeight: 0.12 };

export const GECKO_MOTION: AnimalMotion = {
  rearsTo: 50,
  posture: { neck1: 45, neck2: 40, skull: 5, upperArm: -80, forearm: -50, metacarpus: -70, frontToes: -80, fingers: -95, fingersMiddle: -110, fingerTips: -125, handRoll: -90 },
  duck: { depth: 0.35, neck: 15, speed: 0.5, stride: 0.7, rate: 2.5 },
  walk: {
    gait: { swingFraction: 0.4, maxStride: 0.45, stepHeight: 0.12, sprintStride: 0.5, sprintStepHeight: 0.12, minCadence: 2 },
    speed: 1.6,
    acceleration: 6,
    grip: { tips: 25, thumb: 25 },
  },
  gaits: [TROT, TROT, { swingFraction: 0.55, maxStride: 0.35, stepHeight: 0.14, hind: { reach: 1.45, stepHeight: 0.14 } }],
  run: {
    speed: 3,
    acceleration: 10,
    toTrot: [1.7, 2.1],
    toGallop: [2.5, 2.9],
    shift: 3,
    bounce: { trot: 0, trotAt: 0, gallop: 0.025, gallopAt: 0.645 },
    flex: { lowerBack: 18, chest: 10, pelvis: 11 },
  },
  footfalls: QUADRUPED_FOOTFALLS,
  back: {
    ...QUADRUPED_BACK,
    // the trunk winds from side to side with the steps
    hips: { rise: 0.006, roll: 2, turn: 14 },
    shoulders: { bend: 0, roll: 2, turn: 14 },
    arch: 0,
    tail: { sway: 7, lag: 0.7, follow: 0, followSegments: 0 },
    idle: { sway: 2, period: 6, twitch: 16, every: 4, lasts: 0.5, flicks: 5 },
    turnCalm: 400,
    ease: 8,
  },
  mover: {
    planFrom: 0.3,
    stance: 0.8,
    isSprawled: true,
    squat: 0.03,
    // all but lying on the surface
    climbClearance: 0.24,
    climbSprawl: 1,
    turnRate: 200,
    rounding: 0.25,
    stepOver: 0.2,
    spineBend: 30,
    turnSpread: { front: 0.08, rear: 0.08, still: 1, fullSpeed: 1 },
    embrace: { ahead: 0, width: 0 },
    climb: { time: 0.07, boundTime: 0.06 },
    climbSpeed: 2.4,
    climbSprintSpeed: 4,
    jumpSpeed: 4,
    sprintJumpSpeed: 5,
    maxStride: 0.45,
    fallAfter: 0.15,
    // in magnified units; a small one takes more of a fall
    limpSpeed: 20,
  },
  idle: QUADRUPED_IDLE,
  jump: QUADRUPED_JUMP,
  spine: QUADRUPED_SPINE,
};
