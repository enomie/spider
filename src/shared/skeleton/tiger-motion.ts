/** How the tiger moves, gathered from its settings. */
import type { AnimalMotion } from './animal-motion';
import { QUADRUPED_BACK } from './quadruped-back';
import { QUADRUPED_FOOTFALLS } from './quadruped-footfalls';
import { TIGER_GAITS, TIGER_RUN } from './tiger-gaits';
import { QUADRUPED_JUMP } from './quadruped-jump';
import { TIGER_MOVER } from './tiger-mover';
import { QUADRUPED_SPINE } from './quadruped-spine';
import { TIGER_WALK } from './tiger-walk';
import { QUADRUPED_IDLE } from './quadruped-idle';

export const TIGER_MOTION: AnimalMotion = {
  rearsTo: 62,
  posture: { neck1: 65, neck2: 58, skull: 0, upperArm: -80, forearm: -45, metacarpus: -70, frontToes: -80, fingers: -100, fingersMiddle: -120, fingerTips: -140, handRoll: -90 },
  duck: { depth: 0.3, neck: 40, speed: 0.5, stride: 0.7, rate: 2.5 },
  walk: TIGER_WALK,
  gaits: TIGER_GAITS,
  run: TIGER_RUN,
  footfalls: QUADRUPED_FOOTFALLS,
  back: QUADRUPED_BACK,
  mover: TIGER_MOVER,
  idle: QUADRUPED_IDLE,
  jump: QUADRUPED_JUMP,
  spine: QUADRUPED_SPINE,
};
