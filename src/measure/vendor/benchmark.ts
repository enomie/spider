import type { Budgets } from './budgets';
import { MEASURE } from './config';
import type { Meter, Stats } from './meter';

export interface BenchmarkOptions {
  /** how long is recorded */
  seconds?: number;
}

/** what the game does for one run: the view, the load and putting everything back */
export interface Scene {
  /** further fields of the report that say what was run */
  info?: Record<string, unknown>;
  /** recording begins, so the load starts */
  begin?: () => void;
  /** once per recorded frame */
  step?: (seconds: number) => void;
  /** the game's own reasons to distrust the run */
  problems?: () => string[];
  /** undoes what the run changed */
  end?: () => void;
}

export interface BenchmarkHost {
  meter: Meter;
  budgets: Budgets;
  /** whether the world is ready to be measured */
  isBuilt: () => boolean;
  isHidden: () => boolean;
  environment: () => Record<string, unknown>;
  hasGpuTime: boolean;
}

/** why a run cannot be trusted; empty means it can */
export function findProblems(run: { wasHidden: boolean; wasLoading: boolean; frames: number; longestStall: number }): string[] {
  return [
    run.wasHidden && 'the page was hidden',
    run.wasLoading && 'the world was still being built when recording began',
    run.frames < MEASURE.minimumFrames && 'too few frames',
    run.longestStall >= MEASURE.stall && 'the page stalled while recording',
  ].filter((problem): problem is string => problem !== false);
}

const round = ({ count, average, p95, worst }: Stats): Stats =>
  ({ count, average: Number(average.toFixed(3)), p95: Number(p95.toFixed(3)), worst: Number(worst.toFixed(3)) });

/**
 * A repeatable recording of the meter. It is driven by the frame loop and has no clock of its own: `step` is called
 * once per frame with its length. `setUp` puts the game into the asked for view.
 */
export function createBenchmark<Options extends BenchmarkOptions>(host: BenchmarkHost, setUp: (options: Options) => Scene) {
  const { meter, budgets } = host;
  let step: ((seconds: number) => void) | null = null;

  const run = (options = {} as Options): Promise<Record<string, unknown>> => {
    if (step) return Promise.reject(new Error('a benchmark is already running'));
    const { seconds = MEASURE.benchmarkSeconds } = options;
    const wasOn = meter.isOn;
    meter.isOn = true;
    const scene = setUp(options);

    let waited = 0, ready = 0, recorded = 0, frames = 0;
    let isRecording = false, wasHidden = false, wasLoading = false;
    const hide = (): void => void (wasHidden ||= host.isHidden());
    // a hidden page draws no frames, so it is also asked when its visibility changes
    globalThis.document?.addEventListener('visibilitychange', hide);

    return new Promise((resolve) => {
      step = (frame) => {
        hide();
        if (!isRecording) {
          waited += frame;
          ready = host.isBuilt() ? ready + frame : 0;
          wasLoading = waited >= MEASURE.loadingSeconds;
          if (ready < MEASURE.settleSeconds && !wasLoading) return;
          isRecording = true;
          // only what happens while recording counts; hidden before does not
          wasHidden = host.isHidden();
          // jobs are kept: a quiet scene starts none, those of building the world tell their cost
          meter.reset(MEASURE.benchmarkWindow, 'job.');
          scene.begin?.();
          return;
        }
        frames++;
        recorded += frame;
        scene.step?.(frame);
        if (recorded < seconds) return;

        const names = meter.names().sort();
        const report = {
          problems: [
            ...findProblems({ wasHidden, wasLoading, frames, longestStall: meter.stats('givenUp')?.worst ?? 0 }),
            ...(scene.problems?.() ?? []),
          ],
          environment: host.environment(),
          ...scene.info,
          seconds: Number(recorded.toFixed(2)),
          frames,
          framesPerSecond: Number((frames / recorded).toFixed(1)),
          gpuTime: host.hasGpuTime ? 'measured' : 'not available',
          overBudget: names.filter((name) => budgets.isOverBudget(name, meter.stats(name)!)),
          limits: budgets.limits,
          measurements: Object.fromEntries(names.map((name) => [name, round(meter.stats(name)!)])),
        };

        step = null;
        scene.end?.();
        globalThis.document?.removeEventListener('visibilitychange', hide);
        meter.reset();
        meter.isOn = wasOn;
        resolve({ isTrustworthy: report.problems.length === 0, ...report });
      };
    });
  };

  return {
    run,
    step: (seconds: number): void => step?.(seconds),
  };
}
