import { MEASURE } from './config';

export interface Stats {
  count: number;
  average: number;
  /** 95 of 100 samples are at most this */
  p95: number;
  worst: number;
}

interface Series {
  values: number[];
  /** where the next sample goes once the window is full */
  next: number;
}

/**
 * Times named parts and keeps the latest samples of each. Off, it costs one check per call. Needs no page, so the
 * simulation can use it anywhere.
 */
export function createMeter(now: () => number = () => performance.now(), window: number = MEASURE.window) {
  const series = new Map<string, Series>();
  let size = window;

  const add = (name: string, value: number): void => {
    if (!meter.isOn) return;
    let one = series.get(name);
    if (!one) series.set(name, (one = { values: [], next: 0 }));
    if (one.values.length < size) one.values.push(value);
    else {
      one.values[one.next] = value;
      one.next = (one.next + 1) % size;
    }
  };

  const meter = {
    isOn: false,
    /** set where the GPU can time itself: starts timing and returns what ends it, with the milliseconds to come */
    gpuTimer: null as ((name: string) => () => Promise<number | null>) | null,
    add,
    /** a drawing pass on its own: `render.<name>` is its time on the CPU, `gpu.<name>` on the GPU */
    pass(name: string, run: () => void): void {
      if (!meter.isOn) return run();
      const end = meter.gpuTimer?.(name);
      const since = now();
      run();
      add(`render.${name}`, now() - since);
      if (end) void end().then((milliseconds) => milliseconds !== null && add(`gpu.${name}`, milliseconds));
    },
    /** the moment a part begins, for `stop` */
    start: (): number => (meter.isOn ? now() : NaN),
    /** records the milliseconds since `since`; nothing if measuring was off at the start */
    stop(name: string, since: number): void {
      if (!Number.isNaN(since)) add(name, now() - since);
    },
    stats(name: string): Stats | null {
      const values = series.get(name)?.values;
      if (!values?.length) return null;
      const sorted = [...values].sort((a, b) => a - b);
      return {
        count: sorted.length,
        average: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
        p95: sorted[Math.ceil(sorted.length * 0.95) - 1]!,
        worst: sorted[sorted.length - 1]!,
      };
    },
    names: (): string[] => [...series.keys()],
    /** forgets the samples, except of names that start with `keep`; sets how many are kept from now on */
    reset(next: number = window, keep?: string): void {
      size = next;
      for (const [name, one] of series) {
        if (keep && name.startsWith(keep)) {
          // back into the order of arrival, so the window can grow or shrink
          one.values = [...one.values.slice(one.next), ...one.values.slice(0, one.next)].slice(-size);
          one.next = 0;
        } else series.delete(name);
      }
    },
  };
  return meter;
}

export type Meter = ReturnType<typeof createMeter>;

/** the meter of the running game */
export const meter = createMeter();
