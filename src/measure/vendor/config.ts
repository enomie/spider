/** how measurements are taken, the same in every game; budget values belong to the game */
export const MEASURE = {
  /** samples of each part that are kept for the display */
  window: 240,
  displayEverySeconds: 0.25,
  benchmarkSeconds: 10,
  /** most samples of a part kept by a benchmark */
  benchmarkWindow: 20000,
  /** the world has to stay built this long before a benchmark records */
  settleSeconds: 2,
  /** a benchmark that waits longer for the world records anyway and is not trusted */
  loadingSeconds: 90,
  /** a run that gave up this much time at once, in milliseconds, stalled and is not trusted */
  stall: 200,
  /** a run with fewer frames is not trusted */
  minimumFrames: 30,
} as const;
