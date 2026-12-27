/** What the tiger is tried on, ahead of its start: things to jump over, onto and across, and a trunk to climb. */
import type { Block } from '../../world/obstacle-course';

export const TEST_OBSTACLES: readonly Block[] = [
  // a log to step or jump over
  { size: [0.22, 3], position: [0, 0.18, 3.5], rotation: [0, 0, Math.PI / 2] },
  // two platforms with a gap, broad enough not to be taken for a trunk
  { size: [2.4, 0.8, 2.4], position: [4, 0.4, 4] },
  { size: [2.4, 1.4, 2.4], position: [4, 0.7, 8.4] },
  // a thick beam to jump onto and walk along, on two posts
  { size: [0.38, 6], position: [-4, 1.1, 6], rotation: [Math.PI / 2, 0, 0] },
  { size: [0.15, 1.1], position: [-4, 0.55, 3.6] },
  { size: [0.15, 1.1], position: [-4, 0.55, 8.4] },
  // a tall block: climbed up the face and over the top
  { size: [2.4, 3.2, 2.4], position: [4, 1.6, 13] },
  // trunks to climb: upright, and a slightly leaning one
  { size: [0.45, 7], position: [0, 3.5, 8] },
  { size: [0.4, 6], position: [-1.8, 2.9, 11], rotation: [0, 0, 0.14] },
];
