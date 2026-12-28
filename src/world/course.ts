/** The obstacles of the skeleton animals as a lane of the course, to the side of the others. */
import { TEST_OBSTACLES } from './test-obstacles';
import type { Block } from './obstacle-course';

/** inside the clearing of the forest, past the other lanes */
const LANE = 30.5;

export const TEST_BLOCKS: readonly Block[] = TEST_OBSTACLES.map(({ position: [x, y, z], ...block }) => ({ ...block, position: [x + LANE, y, z] }));

/** a spot on the low platform of that lane */
export const PERCH = { x: LANE + 4, y: 0.8, z: 4 } as const;
