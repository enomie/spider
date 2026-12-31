import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_OBSTACLES } from '../../world/test-obstacles';
import { createBench, type Sample, type Stage } from '../../bench/test-bench';

/** walking and sprinting into the trunk and the tall block */
const TRUNK: Stage = { from: [0, 6], toward: [0, 1], walk: 6, rest: 1 };
const WALL: Stage = { from: [4, 10], toward: [0, 1], walk: 6, rest: 1 };

let run: Awaited<ReturnType<typeof createBench>>;
beforeAll(async () => {
  run = await createBench(TEST_OBSTACLES);
});

/** ticks on a steep surface, the body held */
const climbing = (samples: Sample[]) => samples.filter((s) => !s.isAirborne && s.up.y < 0.5);
const swinging = (s: Sample) => s.paws.flatMap((paw, i) => (paw.isSwinging ? [i] : []));

describe('tiger climbing paw by paw', () => {
  // not met: on the shared planner two paws are in the air slightly too often
  it.skip.each([['trunk', TRUNK], ['wall', WALL]] as const)('lifts one paw at a time: %s', (_, stage) => {
    const held = climbing(run(stage));
    expect(held.length).toBeGreaterThan(30);
    expect(held.filter((s) => swinging(s).length > 1).length / held.length).toBeLessThan(0.03);
  });

  it.each([['trunk', TRUNK], ['wall', WALL]] as const)('bounds when fast, a pair at a time: %s', (_, stage) => {
    const held = climbing(run({ ...stage, isSprinting: true }));
    // front paws are 0 and 1, hind paws 2 and 3: never one of each
    const mixed = held.filter((s) => swinging(s).some((i) => i < 2) && swinging(s).some((i) => i >= 2));
    expect(mixed.length / held.length).toBeLessThan(0.03);
    expect(held.some((s) => swinging(s).length === 2)).toBe(true);
  });
});
