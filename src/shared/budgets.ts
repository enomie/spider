/** what a frame may cost: src/docs/PERFORMANCE.md */
import { createBudgets } from '../measure/vendor/budgets';

export const budgets = createBudgets({
  /** frames per second the demo is built for */
  frameRate: 60,
  /** part of a frame that stays free */
  spareShare: 0.3,
  /** part of a frame the simulation may take */
  tickShare: 0.25,
  /** a frame interval longer than the frame by this factor counts as missed; below it is jitter */
  intervalSlack: 1.2,
  drawCalls: 100,
});
