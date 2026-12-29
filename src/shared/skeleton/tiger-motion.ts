/** How the tiger moves, gathered from its settings. */
import type { AnimalMotion } from './animal-motion';
import { QUADRUPED_BACK } from './quadruped-back';
import { TIGER_GAITS, TIGER_RUN } from './tiger-gaits';
import { QUADRUPED_JUMP } from './quadruped-jump';
import { TIGER_MOVER } from './tiger-mover';
import { QUADRUPED_SPINE } from './quadruped-spine';
import { TIGER_WALK } from './tiger-walk';
import { QUADRUPED_IDLE } from './quadruped-idle';

export const TIGER_MOTION: AnimalMotion = {
  walk: TIGER_WALK,
  gaits: TIGER_GAITS,
  run: TIGER_RUN,
  back: QUADRUPED_BACK,
  mover: TIGER_MOVER,
  idle: QUADRUPED_IDLE,
  jump: QUADRUPED_JUMP,
  spine: QUADRUPED_SPINE,
};
