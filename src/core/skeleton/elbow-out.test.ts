import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { RIFLE } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';

/** meters the right elbow stands out to the side of its shoulder at least, under a heavy gun */
const OUT = 0.14;

describe('the right arm under the machine gun', () => {
  it.each([true, false])('has its elbow well out, aiming: %s', { timeout: 120_000 }, async (isAiming) => {
    let out = Infinity;
    await playRun('humanoid', { seconds: 5, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, i, walker) => {
      walker.hold!({ holdable: RIFLE, target: new Vector3(0, 1.6, 20), isAiming });
      if (i < 180) return;
      const at = (id: string) => poses[segments.findIndex((s) => s.id === id)]!.start;
      // square to the line of the shoulders, however the trunk is turned
      const right = at('upperArmRight').clone().sub(at('upperArmLeft')).setY(0).normalize();
      out = Math.min(out, at('forearmRight').clone().sub(at('upperArmRight')).dot(right));
    });
    expect(out).toBeGreaterThan(OUT);
  });
});
