import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_OBSTACLES } from '../../world/test-obstacles';
import { createBench, summarize, type Stage } from '../../bench/test-bench';

/** the browser scene: each stage walks into one obstacle and then stands */
const STAGES: Record<string, Stage> = {
  floor: { from: [10, 0], toward: [0, 1], walk: 3, rest: 2 },
  log: { from: [0, 2], toward: [0, 1], walk: 1.5, rest: 2 },
  standOnLog: { from: [0, 2.6], toward: [0, 1], walk: 0.6, rest: 2 },
  platform: { from: [4, 1.5], toward: [0, 1], walk: 3, rest: 2 },
  platformEdge: { from: [4, 4], toward: [1, 0], walk: 1.3, rest: 2 },
  platformDrop: { from: [4, 4], toward: [1, 0], walk: 4, rest: 2 },
  beamPost: { from: [-4, 1.4], toward: [0, 1], walk: 3, rest: 2 },
  beamSide: { from: [-2, 6], toward: [-1, 0], walk: 4, rest: 2 },
  beamEnd: { from: [-4, 11], toward: [0, -1], walk: 4, rest: 2 },
  beamPostAngled: { from: [-2.5, 2], toward: [-1, 1], walk: 3, rest: 2 },
  wall: { from: [4, 10], toward: [0, 1], walk: 6, rest: 2 },
  trunk: { from: [0, 6], toward: [0, 1], walk: 5, rest: 2 },
  leaningTrunk: { from: [-1.8, 9], toward: [0, 1], walk: 5, rest: 2 },
};

let run: Awaited<ReturnType<typeof createBench>>;
beforeAll(async () => {
  run = await createBench(TEST_OBSTACLES);
});

describe('tiger paw contact', () => {
  it.each(Object.entries(STAGES))('keeps its paws on a surface: %s', (name, stage) => {
    const figures = summarize(run(stage));
    console.log(name, JSON.stringify(figures));
    expect(figures.allInAir).toBeLessThan(0.02);
    expect(figures.pawInAir).toBeLessThan(0.1);
    expect(figures.stuck).toBeLessThan(0.05);
  });
});
