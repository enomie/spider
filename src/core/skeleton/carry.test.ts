import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { playRun } from '../../bench/motion-bench';
import { TICK } from '../../bench/test-bench';
import type { Crate } from '../../shared/crate';
import { centerOfMass } from './carry';

/** meters a hand may be off its place on the crate, and a crate may sink into the floor or hang above it at rest */
const GRIP = 0.05;
const REST = 0.01;
/** meters ahead of or behind the feet the middle of all weight may be */
const BALANCE = 0.08;
/** meters a trunk or leg bone may reach into the crate */
const INSIDE = 0.02;

const crate = (): Crate => ({ size: [0.45, 0.4, 0.34], mass: 15, position: new Vector3(0, 0.2, 0.04), yaw: 0 });

describe('a crate', () => {
  it('is picked up, carried walking and put down, over the feet and never inside the body', { timeout: 120_000 }, async () => {
    const box = crate();
    const phases: string[] = [];
    let grip = 0;
    let balance = 0;
    let inside = 0;
    let lowest = Infinity;
    let highest = 0;
    let jump = 0;
    let last: Vector3 | null = null;
    const input = (time: number) => ({ x: 0, z: time > 5 && time < 7 ? 0.5 : 0 });
    await playRun('humanoid', { seconds: 12, from: [0, 0], input }, (poses, segments, tick, walker) => {
      const time = tick * TICK;
      if (tick === 30) walker.carry!.lift(box);
      if (time > 8) walker.carry!.putDown();
      const { phase, isHeld } = walker.carry!;
      if (phases.at(-1) !== phase) phases.push(phase);
      lowest = Math.min(lowest, box.position.y - box.size[1] / 2);
      highest = Math.max(highest, box.position.y);
      if (last) jump = Math.max(jump, box.position.distanceTo(last));
      last = box.position.clone();
      const at = (id: string) => poses[segments.findIndex((s) => s.id === id)]!.start;
      const back = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -box.yaw);
      if (isHeld && phase !== 'release') {
        for (const [id, side] of [['metacarpusRight', -1], ['metacarpusLeft', 1]] as const) {
          const wrist = at(id).clone().sub(box.position).applyQuaternion(back);
          grip = Math.max(grip, Math.abs(wrist.x - side * (box.size[0] / 2 + 0.025)), Math.abs(wrist.y - box.size[1] * 0.22));
        }
        const middle = new Vector3();
        const mass = centerOfMass(segments, poses, middle);
        middle.lerp(box.position, box.mass / (mass + box.mass));
        const feet = at('hindToesRight').clone().add(at('hindToesLeft')).multiplyScalar(0.5);
        if (phase === 'carry' && time < 5) balance = Math.max(balance, Math.abs(middle.sub(feet).z));
      }
      segments.forEach((segment, i) => {
        if (!/^(pelvis|lowerBack|chest|thigh|shank|skull|upperArm|forearm)/.test(segment.id)) return;
        for (const t of [0, 0.5, 1]) {
          const point = poses[i]!.start.clone().lerp(poses[i]!.end, t).sub(box.position).applyQuaternion(back);
          const depth = Math.min(box.size[0] / 2 - Math.abs(point.x), box.size[1] / 2 - Math.abs(point.y), box.size[2] / 2 - Math.abs(point.z));
          inside = Math.max(inside, depth);
        }
      });
    });
    expect(phases).toEqual(['idle', 'reach', 'lift', 'carry', 'lower', 'release', 'idle']);
    expect(grip).toBeLessThan(GRIP);
    expect(balance).toBeLessThan(BALANCE);
    expect(inside).toBeLessThan(INSIDE);
    expect(lowest).toBeGreaterThan(-REST);
    expect(highest).toBeGreaterThan(0.8);
    expect(Math.abs(box.position.y - box.size[1] / 2)).toBeLessThan(REST);
    expect(jump).toBeLessThan(0.05);
    expect(box.position.z).toBeGreaterThan(0.5);
  });
});
