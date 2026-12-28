import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { TIGER } from '../../shared/skeleton/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';

const DT = 1 / 60;
const segments = buildSkeleton(TIGER);
const RUN = { x: 0, z: 1, isSprinting: true };

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

const spawn = () => createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments, position: new Vector3() });

/** the tail tip against the root of the tail: to the tiger's left, and up */
function tip(...stages: [seconds: number, input: typeof RUN][]) {
  const tiger = spawn();
  for (const [seconds, input] of stages) for (let tick = 0; tick < seconds / DT; tick++) tiger.update(DT, input);
  const poses = tiger.pose();
  const root = poses[segments.findIndex((s) => s.id === 'tail1')]!.start;
  const end = poses[segments.findIndex((s) => s.id === 'tail8')]!.end;
  const [x, z] = [end.x - root.x, end.z - root.z];
  return { left: x * Math.cos(tiger.heading) - z * Math.sin(tiger.heading), up: end.y - root.y };
}

describe('tiger running', () => {
  it('gallops, rounding and stretching its back', () => {
    const tiger = spawn();
    const chest = segments.findIndex((s) => s.id === 'chest');
    const root = segments.findIndex((s) => s.id === 'pelvis');
    const along = new Vector3(0, 1, 0);
    const bend = [Infinity, -Infinity];
    for (let tick = 0; tick < 8 / DT; tick++) {
      tiger.update(DT, RUN);
      const poses = tiger.pose();
      if (tick < 4 / DT) continue;
      const hips = along.clone().applyQuaternion(poses[root]!.orientation);
      const front = along.clone().applyQuaternion(poses[chest]!.orientation);
      const angle = (Math.atan2(front.clone().cross(hips).x, front.dot(hips)) * 180) / Math.PI;
      bend[0] = Math.min(bend[0]!, angle);
      bend[1] = Math.max(bend[1]!, angle);
    }
    expect(tiger.speed).toBeGreaterThan(5.4);
    expect(bend[1]! - bend[0]!).toBeGreaterThan(40);
  });

  it('carries the curve of its back on into its tail', () => {
    const tiger = spawn();
    const [hips, first] = ['pelvis', 'tail1'].map((id) => segments.findIndex((s) => s.id === id));
    const along = new Vector3(0, 1, 0);
    const bend = [Infinity, -Infinity];
    for (let tick = 0; tick < 8 / DT; tick++) {
      tiger.update(DT, RUN);
      if (tick < 4 / DT) continue;
      const poses = tiger.pose();
      const angle = along.clone().applyQuaternion(poses[hips!]!.orientation).angleTo(along.clone().applyQuaternion(poses[first!]!.orientation));
      bend[0] = Math.min(bend[0]!, angle);
      bend[1] = Math.max(bend[1]!, angle);
    }
    expect(((bend[1]! - bend[0]!) * 180) / Math.PI).toBeGreaterThan(10);
  });

  it.each([1, -1] as const)('swings its tail out against a turn at speed, to side %i', (side) => {
    const turn = { x: side, z: 0, isSprinting: true };
    const walked = tip([3, { ...RUN, isSprinting: false }], [0.6, { ...turn, isSprinting: false }]);
    const ran = tip([3, RUN], [0.6, turn]);
    // +x is to the left of a tiger heading along z
    expect((walked.left - ran.left) * side).toBeGreaterThan(0.08);
  });

  it('raises its tail while it brakes', () => {
    const steady = tip([3, RUN]);
    const braking = tip([3, RUN], [0.4, { x: 0, z: 0, isSprinting: false }]);
    expect(braking.up).toBeGreaterThan(steady.up + 0.15);
  });

  it('stays above the ground while it gathers itself, jumps and lands', () => {
    const tiger = spawn();
    const hips = segments.findIndex((s) => s.id === 'pelvis');
    const still = { x: 0, z: 0 };
    let lowest = Infinity;
    let where = "";
    let belly = Infinity;
    const step = (seconds: number) => {
      for (let tick = 0; tick < seconds / DT; tick++) {
        tiger.update(DT, still);
        const poses = tiger.pose();
        poses.forEach((pose, i) => {
          const [near, far] = segments[i]!.definition.thickness;
          const low = Math.min(pose.start.y - near, pose.end.y - far);
          if (low < lowest) [lowest, where] = [low, `${segments[i]!.id} ${tick} ${tiger.center.y.toFixed(2)} ${tiger.isAirborne}`];
        });
        belly = Math.min(belly, poses[hips]!.start.y);
      }
    };
    tiger.charge();
    step(1.5);
    tiger.release();
    step(2);
    expect(lowest, where).toBeGreaterThan(-0.02);
    expect(belly).toBeGreaterThan(0.4);
  });
});
