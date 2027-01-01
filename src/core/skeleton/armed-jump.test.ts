import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HOLDABLES } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';

describe.each(Object.entries(HOLDABLES))('jumping with the %s', (_name, holdable) => {
  it.each([0, 1])('keeps it in the hands, running ahead %f', { timeout: 120_000 }, async (ahead) => {
    const lost: string[] = [];
    let flown = false;
    await playRun('humanoid', { seconds: 5, from: [0, 0], input: (time) => ({ x: 0, z: time > 2 ? ahead : 0 }), jump: [2.5, 3] }, (_poses, _segments, tick, walker) => {
      walker.hold!({ holdable, isAiming: false, target: new Vector3(0, 1.5, 20) });
      flown ||= walker.isAirborne;
      const { phase } = walker.draw!;
      if (tick > 120 && phase !== 'out') lost.push(`${tick} ${phase} air ${walker.isAirborne}`);
    });
    expect(flown).toBe(true);
    expect(lost.slice(0, 3)).toEqual([]);
  });
});
