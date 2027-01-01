import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HOLDABLES } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';
import { holdableShapes } from '../../shared/holdable-shape';
import { createSlots } from './slots';

describe.each(Object.entries(HOLDABLES))('the %s in its slot', (_name, holdable) => {
  it('stays clear of trunk and legs, behind or beside the body, walking', { timeout: 120_000 }, async () => {
    let nearest = Infinity;
    let slots: ReturnType<typeof createSlots> | null = null;
    await playRun('humanoid', { seconds: 4, from: [0, 0], input: (time) => ({ x: 0, z: time > 2 ? 1 : 0 }) }, (poses, segments, tick) => {
      slots ??= createSlots(segments);
      if (tick % 10 || tick === 0) return;
      const { position, turn } = slots(holdable.slot, holdable, poses);
      // the bone it hangs on is closest by nature
      const bones = ['lowerBack', 'chest', 'skull', 'thighLeft', 'thighRight']
        .filter((id) => holdable.slot !== 'thigh' || id !== 'thighRight')
        .map((id) => poses[segments.findIndex((segment) => segment.id === id)]!);
      for (const { size, at } of holdableShapes(holdable)) {
        for (let z = -0.5; z <= 0.5; z += 0.1) {
          const point = new Vector3(at[0], at[1], at[2] + z * size[2]).applyQuaternion(turn).add(position);
          for (const { start, end } of bones) {
            for (const share of [0, 0.25, 0.5, 0.75, 1]) nearest = Math.min(nearest, point.distanceTo(start.clone().lerp(end, share)));
          }
        }
      }
    });
    expect(nearest).toBeGreaterThan(0.09);
  });
});
