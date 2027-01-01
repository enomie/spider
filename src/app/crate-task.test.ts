import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { playRun } from '../bench/motion-bench';
import { TICK } from '../bench/test-bench';
import { createCrateTask } from './crate-task';

describe('the crate of the demo', () => {
  it('is walked up to and picked up, and falls once let go', { timeout: 120_000 }, async () => {
    const crate = { size: [0.45, 0.4, 0.34] as const, mass: 15, position: new Vector3(), yaw: 0 };
    const task = createCrateTask(crate, () => 0);
    task.place(new Vector3(), 0.6);
    let asked = { x: 0, z: 0 };
    let held = false;
    let carrier: Parameters<typeof task.toggle>[0];
    await playRun('humanoid', { seconds: 9, from: [0, 0], input: () => asked }, (_poses, _segments, tick, walker) => {
      carrier = { position: walker.position, heading: walker.heading, phase: walker.carry!.phase, lift: walker.carry!.lift, putDown: walker.carry!.putDown };
      if (tick === 1) task.toggle(carrier);
      asked = task.steer({ x: 0, z: 0 }, carrier);
      held ||= walker.carry!.isHeld && tick * TICK < 9;
    });
    expect(held).toBe(true);
    expect(crate.position.y).toBeGreaterThan(0.8);
    for (let i = 0; i < 120; i++) task.update(TICK, false);
    expect(crate.position.y).toBeCloseTo(0.2);
  });
});
