import type { Budgets } from './budgets';
import { MEASURE } from './config';
import type { Meter } from './meter';
import { makeMovable } from './movable';

/** the order of the rows; an entry ending in a dot stands for all parts below it, as they were first measured */
const ORDER = [
  'frame', 'cpu', 'gpu', 'tick', 'tick.', 'view.', 'render', 'render.', 'gpu.', 'ticksPerFrame', 'givenUp', 'drawCalls',
  'triangles', 'job.',
];
/** parts that are a number of things, not milliseconds */
const COUNTS = ['ticksPerFrame', 'drawCalls', 'triangles'];

export interface Line {
  text: string;
  isOver: boolean;
}

/** every name in the order shown; names the order does not know come last, so nothing measured is hidden */
export function orderRows(names: readonly string[]): string[] {
  const place = (name: string): number => {
    const own = ORDER.indexOf(name);
    if (own >= 0) return own;
    const group = ORDER.findIndex((entry) => entry.endsWith('.') && name.startsWith(entry));
    return group >= 0 ? group : ORDER.length;
  };
  return [...names].sort((a, b) => place(a) - place(b));
}

export function formatLines(meter: Meter, budgets: Budgets, hasGpuTime: boolean, counts: readonly string[] = []): Line[] {
  const isCount = new Set([...COUNTS, ...counts]);
  const measured = meter.names();
  // without GPU times its row stays, saying so
  const names = orderRows(hasGpuTime || measured.includes('gpu') ? measured : [...measured, 'gpu']);
  const width = Math.max(17, ...names.map((name) => name.length + 1));
  const lines = [{ text: `${'ms'.padEnd(width)}${['avg', 'p95', 'worst', 'budget'].map((head) => head.padStart(8)).join('')}`, isOver: false }];
  for (const name of names) {
    const stats = meter.stats(name);
    if (!stats) {
      lines.push({ text: `${name.padEnd(width)}not available`, isOver: false });
      continue;
    }
    const cell = (value: number): string => (isCount.has(name) ? String(Math.round(value)) : value.toFixed(1)).padStart(8);
    const limit = budgets.limits[name];
    const values = [stats.average, stats.p95, stats.worst].map(cell).join('');
    lines.push({ text: `${name.padEnd(width)}${values}${limit === undefined ? '' : cell(limit)}`, isOver: budgets.isOverBudget(name, stats) });
  }
  return lines;
}

/** The measurements against their budgets, for developing. Styled by `display.css`. */
export function createMeterDisplay(meter: Meter, budgets: Budgets, hasGpuTime: boolean, counts?: readonly string[]) {
  const root = document.createElement('div');
  root.className = 'meter';
  const movable = makeMovable(root);
  let waited = Infinity;

  return {
    root,
    /** called every frame; rewrites the text now and then */
    update(seconds: number): void {
      waited += seconds;
      if (waited < MEASURE.displayEverySeconds) return;
      waited = 0;
      root.replaceChildren(...formatLines(meter, budgets, hasGpuTime, counts).map(({ text, isOver }) => {
        const element = document.createElement('div');
        element.textContent = text;
        if (isOver) element.className = 'over';
        return element;
      }));
      // its size changes with the rows, and the window may have shrunk
      movable.stayInside();
    },
  };
}
