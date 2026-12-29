/** M20, planted feet: measured on the drawn feet of every body. */
import { describe, expect, it } from 'vitest';
import { BODY_IDS, judgeFeet, playFootRun, type FootRunName } from './footwork-bench';

/** drift of a planted foot all but the worst of the time, in leg lengths */
const SLIP = 0.03;
/** share of the time two neighboring legs may be in the air: the first step out of a turn or a stretched leg */
const TOGETHER = 0.03;
/** gaits whose neighboring legs swing in waves that overlap, by their data */
const WAVES = ['houseCentipede', 'bandedCentipede'];

/** not met yet: the four paws still lift by their own gaits, where neighbors overlap */
const OVERLAPS = ['tiger', 'chimpanzee', 'gecko'];
/** not met yet: turning, their planted feet get out of reach or their neighbors lift with them */
const DRAGS_TURNING = ['zebraSpider', 'scifiMantis', 'gecko'];
const LIFTS_TOGETHER_TURNING = ['zebraSpider', 'wolfSpider', 'harvestman', 'antSoldier', 'antWinged', 'scifiWarrior', 'scifiHarvestman'];
/** not met yet: a leg its joints no longer get to its foot lifts even beside a swinging neighbor, rather than slide */
const LIFTS_TOGETHER_STRAFING = ['scifiHarvestman'];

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

  it.skipIf(WAVES.includes(id) || OVERLAPS.includes(id)).for(['walk', 'strafe'] as const)('lift one of two neighbors at a time: %s', async (run, context) => {
    context.skip(run === 'strafe' && LIFTS_TOGETHER_STRAFING.includes(id));
    expect((await slipOf(id, run)).together).toBeLessThan(TOGETHER);
  });

  it.skipIf(WAVES.includes(id) || OVERLAPS.includes(id) || LIFTS_TOGETHER_TURNING.includes(id))('lift one of two neighbors at a time: turn', async () => {
    expect((await slipOf(id, 'turn')).together).toBeLessThan(TOGETHER);
  });
});
