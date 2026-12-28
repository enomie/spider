/** How the tiger moves, gathered from its settings. */
import type { AnimalMotion } from './animal-motion';
import { TIGER_BACK } from './tiger-back';
import { TIGER_GAITS, TIGER_RUN } from './tiger-gaits';
import { TIGER_JUMP } from './tiger-jump';
import { TIGER_MOVER } from './tiger-mover';
import { TIGER_SPINE } from './tiger-spine';
import { TIGER_WALK } from './tiger-walk';

export const TIGER_MOTION: AnimalMotion = {
  walk: TIGER_WALK,
  gaits: TIGER_GAITS,
  run: TIGER_RUN,
  back: TIGER_BACK,
  mover: TIGER_MOVER,
  jump: TIGER_JUMP,
  spine: TIGER_SPINE,
};
