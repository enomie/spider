import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { playRun } from '../bench/motion-bench';
import { TICK } from '../bench/test-bench';
import { createLooseThing } from './loose-thing';
import { createCrateTask } from './crate-task';

describe('the crate of the demo', () => {
  it('is walked up to and picked up, and falls and lies solid once let go', { timeout: 120_000 }, async () => {
    const crate = { size: [0.45, 0.4, 0.34] as const, mass: 15, position: new Vector3(), yaw: 0 };
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.5, 10).setTranslation(0, -0.5, 0));
    const body = createLooseThing(RAPIER, world, [{ size: crate.size, at: [0, 0, 0] }], crate.mass, { isGround: true, isUpright: true });
    const task = createCrateTask(crate, () => 0, body);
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
    for (let i = 0; i < 120; i++) {
      task.update(false, new Vector3(5, 0, 5));
      world.step();
    }
    expect(crate.position.y).toBeCloseTo(0.2, 1);
    expect(body.isLoose).toBe(true);
  });
});
