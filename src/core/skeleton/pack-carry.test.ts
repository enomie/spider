import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { playRun } from '../../bench/motion-bench';
import { BACKPACKS } from '../../shared/backpack';
import { createPackCarry, type PackPhase } from './pack-carry';

describe.each(Object.entries(BACKPACKS))('the %s', (_name, pack) => {
  it.each([0, 1])('goes to the hand and back without a jump, clear of the trunk, walking %f', { timeout: 120_000 }, async (ahead) => {
    const seen: PackPhase[] = [];
    let jump = 0;
    let nearest = Infinity;
    let last: Vector3 | null = null;
    let carry: ReturnType<typeof createPackCarry> | null = null;
    await playRun('humanoid', { seconds: 6, from: [0, 0], input: () => ({ x: 0, z: ahead }) }, (poses, segments, tick) => {
      carry ??= createPackCarry(segments, pack);
      if (tick === 60 || tick === 220) carry.toggle();
      carry.update(poses, 1 / 60, true);
      if (seen.at(-1) !== carry.phase) seen.push(carry.phase);
      const middle = new Vector3(...pack.shell.at).applyQuaternion(carry.place.turn).add(carry.place.position);
      // against how it moves with the body
      const now = middle.clone().sub(poses[segments.findIndex((segment) => segment.id === 'pelvis')]!.start);
      if (last && tick > 10) jump = Math.max(jump, now.distanceTo(last));
      last = now;
      for (const id of ['chest', 'lowerBack']) {
        const { start, end } = poses[segments.findIndex((segment) => segment.id === id)]!;
        nearest = Math.min(nearest, middle.distanceTo(start.clone().lerp(end, 0.5)));
      }
    });
    expect(seen).toEqual(['worn', 'off', 'held', 'on', 'worn']);
    expect(jump).toBeLessThan(0.1);
    expect(nearest).toBeGreaterThan(0.14);
  });
});
