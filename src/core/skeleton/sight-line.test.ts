import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAUNCHER, PISTOL, RIFLE } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';

/** radians the sight line may miss the target, and meters the aiming eye may lie off it */
const MISS = 0.004;
const OFF = 0.002;
/** radians held ready: loose arms breathe more than aimed ones */
const MISS_READY = 0.012;
/** meters from the eye to the rear sight at least: closer, the notch fills the picture */
const RELIEF = 0.2;
/** meters to each side of the sight line that the picture takes, and how far under it the hands stay: no higher than the slide the sights stand on */
const CORRIDOR = 0.02;
const CLEAR = 0.0145;

const HELD = [['pistol', PISTOL], ['rifle', RIFLE], ['launcher', LAUNCHER]] as const;

describe.each(HELD)('seeing through the sights of the %s', (_name, holdable) => {
  it.each([[0, 1.6, 4], [1.5, 0.3, 5], [-2, 2.5, 6], [0, 1.6, 30]])('has eye, sights and target in one line: %d, %d, %d', { timeout: 120_000 }, async (x, y, z) => {
    const target = new Vector3(x, y, z);
    let miss = 0;
    let off = 0;
    let relief = Infinity;
    await playRun('humanoid', { seconds: 5, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, i, walker) => {
      walker.hold!({ holdable: holdable, target, isAiming: true });
      if (i < 180 || !walker.held) return;
      const eye = poses[segments.findIndex((s) => s.id === 'eyeRight')]!.start;
      const rear = new Vector3(...holdable.sight.rear).applyQuaternion(walker.held.turn).add(walker.held.position);
      const line = new Vector3(0, 0, 1).applyQuaternion(walker.held.turn);
      miss = Math.max(miss, line.angleTo(target.clone().sub(rear)));
      off = Math.max(off, rear.clone().sub(eye).cross(line).length());
      relief = Math.min(relief, rear.clone().sub(eye).dot(line));
    });
    expect(miss).toBeLessThan(MISS);
    expect(off).toBeLessThan(OFF);
    expect(relief).toBeGreaterThan(RELIEF);
  });

  it.each([[0, 1.6, 6], [1.5, 0.3, 8], [-2, 2.5, 9], [0, 1.6, 30]])('points at the target held ready too: %d, %d, %d', { timeout: 120_000 }, async (x, y, z) => {
    const target = new Vector3(x, y, z);
    let miss = 0;
    await playRun('humanoid', { seconds: 5, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (_poses, _segments, i, walker) => {
      walker.hold!({ holdable, target, isAiming: false });
      if (i < 180 || !walker.held) return;
      const rear = new Vector3(...holdable.sight.rear).applyQuaternion(walker.held.turn).add(walker.held.position);
      miss = Math.max(miss, new Vector3(0, 0, 1).applyQuaternion(walker.held.turn).angleTo(target.clone().sub(rear)));
    });
    expect(miss).toBeLessThan(MISS_READY);
  });

  it('keeps the hands out of the sight picture', { timeout: 120_000 }, async () => {
    let highest = -Infinity;
    let which = '';
    await playRun('humanoid', { seconds: 4, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, i, walker) => {
      walker.hold!({ holdable: holdable, target: new Vector3(0, 1.6, 20), isAiming: true });
      if (i < 180 || !walker.held) return;
      const back = walker.held.turn.clone().invert();
      segments.forEach(({ id, definition }, k) => {
        if (!/^(metacarpus|frontToes|frontDigit|frontMiddle|frontTips|thumb)/.test(id)) return;
        const at = poses[k]!.end.clone().sub(walker.held!.position).applyQuaternion(back);
        // how far its skin reaches above the sight line, near enough to it to hide something
        const over = at.y + definition.thickness[1] - holdable.sight.rear[1];
        if (Math.abs(at.x) < CORRIDOR && over > highest) [highest, which] = [over, id];
      });
    });
    expect(highest, which).toBeLessThan(-CLEAR);
  });
});
