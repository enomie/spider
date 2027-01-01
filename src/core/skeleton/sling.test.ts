import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAUNCHER, RIFLE } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';
import { holdableShapes } from '../../shared/holdable-shape';
import { createSling } from './sling';

describe.each([['rifle', RIFLE], ['launcher', LAUNCHER]] as const)('the %s on its sling', (_name, holdable) => {
  it('hangs behind the back, clear of the trunk, walking and ducked', { timeout: 120_000 }, async () => {
    let nearest = Infinity;
    let behind = Infinity;
    let sling: ReturnType<typeof createSling> | null = null;
    await playRun('humanoid', { seconds: 4, from: [0, 0], input: (time) => ({ x: 0, z: time > 2 ? 1 : 0 }), actions: [] }, (poses, segments, tick, walker) => {
      sling ??= createSling(segments, holdable);
      if (tick % 20 || tick === 0) return;
      const { position, turn } = sling(poses);
      const forward = new Vector3(Math.sin(walker.heading), 0, Math.cos(walker.heading));
      const trunk = ['lowerBack', 'chest', 'skull'].map((id) => poses[segments.findIndex((segment) => segment.id === id)]!);
      for (const { size, at } of holdableShapes(holdable)) {
        for (let z = -0.5; z <= 0.5; z += 0.1) {
          const point = new Vector3(at[0], at[1], at[2] + z * size[2]).applyQuaternion(turn).add(position);
          for (const { start, end } of trunk) {
            for (const share of [0, 0.5, 1]) nearest = Math.min(nearest, point.distanceTo(start.clone().lerp(end, share)));
          }
          behind = Math.min(behind, trunk[1]!.start.clone().sub(point).dot(forward));
        }
      }
    });
    expect(nearest).toBeGreaterThan(0.12);
    expect(behind).toBeGreaterThan(0);
  });
});
