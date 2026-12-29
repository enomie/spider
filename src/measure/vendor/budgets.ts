import type { Stats } from './meter';

/** what a frame may cost; each game sets its values */
export interface Budget {
  /** frames per second the game is built for */
  frameRate: number;
  /** part of a frame that stays free */
  spareShare: number;
  /** part of a frame one tick may take, as it lands in one frame */
  tickShare: number;
  /** a frame interval longer than the frame by this factor counts as missed; below it is jitter */
  intervalSlack: number;
  drawCalls: number;
}

/** judged by the worst sample, as they may not be exceeded even once; all others by the 95th percentile */
const NEVER_OVER = new Set(['drawCalls', 'givenUp']);

/** The most each part may reach, by the name it is measured under; `more` adds the game's own parts. */
export function createBudgets(budget: Budget, more: Readonly<Record<string, number>> = {}) {
  const frame = 1000 / budget.frameRate;
  const limits: Readonly<Record<string, number>> = {
    frame: frame * budget.intervalSlack,
    cpu: frame * (1 - budget.spareShare),
    gpu: frame * (1 - budget.spareShare),
    tick: frame * budget.tickShare,
    drawCalls: budget.drawCalls,
    givenUp: 0,
    ...more,
  };
  return {
    limits,
    /** parts without a budget are only shown */
    isOverBudget(name: string, stats: Stats): boolean {
      const limit = limits[name];
      if (limit === undefined) return false;
      return (NEVER_OVER.has(name) ? stats.worst : stats.p95) > limit;
    },
  };
}

export type Budgets = ReturnType<typeof createBudgets>;
