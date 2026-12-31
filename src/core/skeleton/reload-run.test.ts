import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAUNCHER, PISTOL, RIFLE } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';
import { TICK } from '../../bench/test-bench';
import { gripFrame } from './grip-pose';

/** meters the support wrist may miss its grip once the magazine is in */
const BACK = 0.01;

describe.each([['pistol', PISTOL], ['rifle', RIFLE], ['launcher', LAUNCHER]] as const)('the %s fired and reloaded walking', (_name, holdable) => {
  it('takes the hand away, gets one magazine in and the hand back on its grip', { timeout: 120_000 }, async () => {
    let away = 0;
    let reloads = 0;
    let miss = Infinity;
    await playRun('humanoid', { seconds: 7, from: [0, 0], input: () => ({ x: 0, z: 1 }) }, (poses, segments, tick, walker) => {
      const time = tick * TICK;
      const target = walker.position.clone().add(new Vector3(0, 1.5, 10));
      walker.hold!({ holdable, target, isAiming: false, shots: time > 1 ? 1 : 0, isReloading: time > 2 && time < 2.1 });
      const { held } = walker;
      if (!held) return;
      const wrist = poses[segments.findIndex((s) => s.id === 'metacarpusLeft')]!.start;
      miss = wrist.distanceTo(gripFrame(holdable.grips.support!, held.position, held.turn).wrist);
      if (time > 2) away = Math.max(away, miss);
      reloads = held.reloads ?? 0;
    });
    expect(away).toBeGreaterThan(0.15);
    expect(reloads).toBe(1);
    expect(miss).toBeLessThan(BACK);
  });
});
