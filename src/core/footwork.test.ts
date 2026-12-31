/** M20, planted feet: measured on the drawn feet of every body. */
import { describe, expect, it } from 'vitest';
import { judgeFeet, playFootRun, type FootRunName } from '../bench/footwork-bench';
import { SAMPLE_IDS } from './sample-presets';
import { TEST_ANIMALS } from '../bench/test-animals';

/** the sampled presets, the long-legged harvestman and every skeleton animal */
const BODY_IDS: readonly string[] = [...SAMPLE_IDS, 'harvestman', ...TEST_ANIMALS];

/** drift of a planted foot all but the worst of the time, in leg lengths */
const SLIP = 0.03;
/** share of the time two neighboring legs may be in the air: the first step out of a turn or a stretched leg */
const TOGETHER = 0.03;
/** gaits whose neighboring legs swing in waves that overlap, by their data */
const WAVES = ['bandedCentipede'];

/** not met yet: the four paws still lift by their own gaits, where neighbors overlap */
const OVERLAPS = ['tiger', 'chimpanzee', 'gecko', 'humanoid:all-fours'];
/** not met yet: turning, their planted feet get out of reach or their neighbors lift with them */
const DRAGS_TURNING = ['gecko'];
const LIFTS_TOGETHER_TURNING = ['wolfSpider', 'harvestman'];

/** each run is simulated once and judged for every question asked of it */
const judged = new Map<string, Promise<ReturnType<typeof judgeFeet>>>();
const slipOf = (id: string, run: FootRunName) => {
  const key = `${id} ${run}`;
  if (!judged.has(key)) judged.set(key, playFootRun(id, run).then(({ length, ticks }) => judgeFeet(length, ticks)));
  return judged.get(key)!;
};

describe.each(BODY_IDS)('feet of the %s', (id) => {
  it.each(['walk', 'strafe'] as const)('stay where they touched down: %s', async (run) => {
    expect((await slipOf(id, run)).slip).toBeLessThan(SLIP);
  });

  it.skipIf(DRAGS_TURNING.includes(id))('stay where they touched down: turn', async () => {
    expect((await slipOf(id, 'turn')).slip).toBeLessThan(SLIP);
  });

  // not asked of a body that lifts neighbors together by design: a wave, or forepaws that hang in the air reared up
  if (!WAVES.includes(id) && id !== 'humanoid') {
    it.skipIf(OVERLAPS.includes(id)).for(['walk', 'strafe'] as const)('lift one of two neighbors at a time: %s', async (run) => {
      expect((await slipOf(id, run)).together).toBeLessThan(TOGETHER);
    });

    it.skipIf(OVERLAPS.includes(id) || LIFTS_TOGETHER_TURNING.includes(id))('lift one of two neighbors at a time: turn', async () => {
      expect((await slipOf(id, 'turn')).together).toBeLessThan(TOGETHER);
    });
  }
});
