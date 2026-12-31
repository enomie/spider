import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAUNCHER, RIFLE } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';

/** meters the right elbow hangs below its shoulder at least, and stands out to the side of it at most and least */
const DROP = 0.19;
const OUT = [0.05, 0.12] as const;
/** radians the right wrist is bent at most */
const BEND = 0.5;

describe.each([['machine gun', RIFLE], ['rocket launcher', LAUNCHER]] as const)('the right arm under the %s', (_name, holdable) => {
  it.each([true, false])('is relaxed: elbow down and a little out, wrist straight, aiming: %s', { timeout: 120_000 }, async (isAiming) => {
    let drop = Infinity;
    let out = 0;
    let bend = 0;
    await playRun('humanoid', { seconds: 5, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, i, walker) => {
      walker.hold!({ holdable, target: new Vector3(0, 1.6, 20), isAiming });
      if (i < 180) return;
      const at = (id: string) => poses[segments.findIndex((s) => s.id === id)]!.start;
      // square to the line of the shoulders, however the trunk is turned
      const right = at('upperArmRight').clone().sub(at('upperArmLeft')).setY(0).normalize();
      drop = Math.min(drop, at('upperArmRight').y - at('forearmRight').y);
      out = at('forearmRight').clone().sub(at('upperArmRight')).dot(right);
      bend = Math.max(bend, at('metacarpusRight').clone().sub(at('forearmRight')).angleTo(at('frontToesRight').clone().sub(at('metacarpusRight'))));
    });
    expect(drop).toBeGreaterThan(DROP);
    expect(out).toBeGreaterThan(OUT[0]);
    expect(out).toBeLessThan(OUT[1]);
    expect(bend).toBeLessThan(BEND);
  });
});
