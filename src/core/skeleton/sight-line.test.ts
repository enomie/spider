import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PISTOL } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';

/** radians the sight line may miss the target, and meters the aiming eye may lie off it */
const MISS = 0.004;
const OFF = 0.002;
/** meters to each side of the sight line that the picture takes, and how far under it the hands stay: no higher than the slide the sights stand on */
const CORRIDOR = 0.02;
const CLEAR = 0.0145;

describe('seeing through the sights', () => {
  it.each([[0, 1.6, 4], [1.5, 0.3, 5], [-2, 2.5, 6], [0, 1.6, 30]])('has eye, sights and target in one line: %d, %d, %d', { timeout: 120_000 }, async (x, y, z) => {
    const target = new Vector3(x, y, z);
    let miss = 0;
    let off = 0;
    await playRun('humanoid', { seconds: 5, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, i, walker) => {
      walker.hold!({ holdable: PISTOL, target, isAiming: true });
      if (i < 180 || !walker.held) return;
      const eye = poses[segments.findIndex((s) => s.id === 'eyeRight')]!.start;
      const rear = new Vector3(...PISTOL.sight.rear).applyQuaternion(walker.held.turn).add(walker.held.position);
      const line = new Vector3(0, 0, 1).applyQuaternion(walker.held.turn);
      miss = Math.max(miss, line.angleTo(target.clone().sub(rear)));
      off = Math.max(off, rear.clone().sub(eye).cross(line).length());
    });
    expect(miss).toBeLessThan(MISS);
    expect(off).toBeLessThan(OFF);
  });

  it('keeps the hands out of the sight picture', { timeout: 120_000 }, async () => {
    let highest = -Infinity;
    let which = '';
    await playRun('humanoid', { seconds: 4, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, i, walker) => {
      walker.hold!({ holdable: PISTOL, target: new Vector3(0, 1.6, 20), isAiming: true });
      if (i < 180 || !walker.held) return;
      const back = walker.held.turn.clone().invert();
      segments.forEach(({ id, definition }, k) => {
        if (!/^(metacarpus|frontToes|frontDigit|frontMiddle|frontTips|thumb)/.test(id)) return;
        const at = poses[k]!.end.clone().sub(walker.held!.position).applyQuaternion(back);
        // how far its skin reaches above the sight line, near enough to it to hide something
        const over = at.y + definition.thickness[1] - PISTOL.sight.rear[1];
        if (Math.abs(at.x) < CORRIDOR && over > highest) [highest, which] = [over, id];
      });
    });
    expect(highest, which).toBeLessThan(-CLEAR);
  });
});
