import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TIGER } from '../shared/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';

const DT = 1 / 60;
const segments = buildSkeleton(TIGER);
const RUN = { x: 0, z: 1, isSprinting: true };

/** runs at `speed` and reports, over the steady part, what matters */
function run(speed: number, seconds = 8, probe = () => 0) {
  const tiger = createLocomotion(TIGER, segments, probe);
  tiger.setRunSpeed(speed);
  const chest = segments.findIndex((s) => s.id === 'chest');
  const root = segments.findIndex((s) => s.id === 'pelvis');
  const forward = new Vector3(0, 1, 0);
  const side = new Vector3(1, 0, 0);
  let miss = 0;
  let aerial = 0;
  /** range of the angle between hips and chest, degrees */
  const bend = [Infinity, -Infinity];
  for (let tick = 0; tick < seconds / DT; tick++) {
    tiger.update(DT, RUN);
    const poses = tiger.pose();
    if (tick < 4 / DT) continue;
    for (const paw of tiger.paws) {
      if (!paw.isSwinging) miss = Math.max(miss, poses[paw.chain.toes]!.start.distanceTo(paw.point));
    }
    if (tiger.paws.every((p) => p.isSwinging)) aerial++;
    const hips = forward.clone().applyQuaternion(poses[root]!.orientation);
    const front = forward.clone().applyQuaternion(poses[chest]!.orientation);
    const angle = (Math.atan2(front.clone().cross(hips).dot(side), front.dot(hips)) * 180) / Math.PI;
    bend[0] = Math.min(bend[0]!, angle);
    bend[1] = Math.max(bend[1]!, angle);
  }
  return { tiger, miss, aerial: aerial / ((seconds - 4) / DT), flex: bend[1]! - bend[0]! };
}

describe('tiger running', () => {
  it('trots with moments off the ground', () => {
    const { tiger, miss, aerial } = run(2.8);
    expect(tiger.gait).toBeCloseTo(1, 1);
    expect(tiger.speed).toBeGreaterThan(2.6);
    expect(aerial).toBeGreaterThan(0.05);
    expect(miss).toBeLessThan(0.05);
  });

  it('gallops, rounding and stretching its back', () => {
    const { tiger, miss, aerial, flex } = run(6);
    expect(tiger.gait).toBeCloseTo(2, 1);
    expect(tiger.speed).toBeGreaterThan(5.4);
    expect(aerial).toBeGreaterThan(0.1);
    expect(flex).toBeGreaterThan(40);
    expect(miss).toBeLessThan(0.08);
  });

  it('changes gait without a jerk', () => {
    const tiger = createLocomotion(TIGER, segments, () => 0);
    let before = tiger.pose();
    let leap = 0;
    for (let tick = 0; tick < 12 / DT; tick++) {
      // away from a stand into the gallop, then back to a walk
      tiger.update(DT, { ...RUN, isSprinting: tick < 6 / DT });
      const poses = tiger.pose();
      const travel = tiger.speed * DT;
      poses.forEach((pose, i) => (leap = Math.max(leap, pose.end.distanceTo(before[i]!.end) - travel)));
      before = poses;
    }
    expect(leap).toBeLessThan(0.2);
  });
});
