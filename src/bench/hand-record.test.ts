/**
 * Not part of the test run: `HANDS=record` writes where the arms are to `hand-recording.json` (again, over it: add `-u`),
 * `HANDS=compare` says how far they are from it now. See `hand-bench.ts`.
 */
import { describe, expect, it } from 'vitest';
import { HAND_RUNS, handDeviation, recordHands, type HandRun } from './hand-bench';
import { TEST_ANIMALS } from './test-animals';

const MODE = import.meta.env.HANDS as string | undefined;
/** nothing before the first recording */
const RECORDED = Object.values(import.meta.glob<Record<string, HandRun>>('./hand-recording.json', { eager: true, import: 'default' }))[0];

describe.skipIf(!MODE)('where the arms are', () => {
  it(`${MODE}s every animal through every movement`, { timeout: 600_000 }, async () => {
    const now: Record<string, HandRun> = {};
    for (const animal of TEST_ANIMALS) {
      for (const run of Object.keys(HAND_RUNS) as (keyof typeof HAND_RUNS)[]) now[`${animal} ${run}`] = await recordHands(animal, run);
    }
    if (MODE === 'record') {
      await expect(`${JSON.stringify(now)}\n`).toMatchFileSnapshot('./hand-recording.json');
      return;
    }
    const was = RECORDED!;
    console.table(Object.fromEntries(Object.entries(now).map(([name, run]) => {
      const { most, sample } = handDeviation(was[name]!, run);
      return [name, { offMillimeters: Math.round(most * 10) / 10, atSample: sample, height: run.height, upright: run.upright }];
    })));
  });
});
