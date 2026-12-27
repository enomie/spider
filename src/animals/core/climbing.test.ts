import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TIGER } from '../shared/tiger';
import type { Sight } from './jumping';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';

const DT = 1 / 60;
const segments = buildSkeleton(TIGER);
const AXIS = new Vector3(0, 0, 3);

/** an upright round trunk ahead of the start, as rays see it from outside */
function trunk(radius: number, top = 20): Sight {
  return {
    cast(from, to, point, normal) {
      const d = new Vector3().subVectors(to, from);
      const [x, z] = [from.x - AXIS.x, from.z - AXIS.z];
      const a = d.x * d.x + d.z * d.z;
      const b = 2 * (x * d.x + z * d.z);
      const under = b * b - 4 * a * (x * x + z * z - radius * radius);
      if (a === 0 || under < 0) return false;
      const t = (-b - Math.sqrt(under)) / (2 * a);
      if (t <= 0 || t > 1 || from.y + d.y * t > top) return false;
      point.copy(from).addScaledVector(d, t);
      normal?.set(point.x - AXIS.x, 0, point.z - AXIS.z).normalize();
      return true;
    },
    distanceTo: () => Infinity,
  };
}

const FACING = { x: 0, z: 1 };
const HOLD = { x: 0, z: 0, facing: FACING };
const UPWARD = { x: 0, z: 1, facing: FACING };
const DOWNWARD = { x: 0, z: -1, facing: FACING };

function climber(radius = 0.4, top?: number) {
  const tiger = createLocomotion(TIGER, segments, () => 0, new Vector3(), trunk(radius, top));
  const run = (seconds: number, input: typeof HOLD) => {
    let miss = 0;
    for (let tick = 0; tick < seconds / DT; tick++) {
      tiger.update(DT, input);
      const poses = tiger.pose();
      for (const paw of tiger.paws) miss = Math.max(miss, poses[paw.chain.toes]!.start.distanceTo(paw.point));
    }
    return miss;
  };
  const leap = () => {
    tiger.charge();
    tiger.update(DT, HOLD);
    return tiger.release(new Vector3(0, 1.5, AXIS.z - radius), new Vector3(0, 0, -1));
  };
  return { tiger, run, leap };
}

describe('tiger climbing', () => {
  it('leaps at a thick trunk and hangs on its paws', () => {
    const { tiger, run, leap } = climber();
    expect(leap()).toBe(true);
    run(1, HOLD);
    expect(tiger.isClimbing).toBe(true);
    expect(run(0.5, HOLD)).toBeLessThan(0.08);
  });

  it('bounds up and slips when it only holds', () => {
    const { tiger, run, leap } = climber();
    leap();
    run(1, HOLD);
    const start = tiger.position.y;
    const miss = run(3, UPWARD);
    expect(tiger.position.y).toBeGreaterThan(start + 2);
    expect(miss).toBeLessThan(0.1);
    const top = tiger.position.y;
    run(1, HOLD);
    expect(tiger.position.y).toBeLessThan(top - 0.05);
    expect(tiger.isClimbing).toBe(true);
  });

  it('slides back down and stands on the ground again', () => {
    const { tiger, run, leap } = climber();
    leap();
    run(1, HOLD);
    run(2, UPWARD);
    run(5, DOWNWARD);
    expect(tiger.isClimbing).toBe(false);
    expect(tiger.position.y).toBeLessThan(1);
    expect(tiger.position.z).toBeLessThan(AXIS.z - 1);
  });

  it('jumps off with the jump key', () => {
    const { tiger, run, leap } = climber();
    leap();
    run(1, HOLD);
    run(2, UPWARD);
    tiger.charge();
    expect(tiger.release()).toBe(true);
    run(1.5, HOLD);
    expect(tiger.isClimbing).toBe(false);
    expect(tiger.position.y).toBeLessThan(1);
    expect(tiger.position.z).toBeLessThan(AXIS.z - 2);
  });

  it('stops below the top of the wood', () => {
    const { tiger, run, leap } = climber(0.4, 4);
    leap();
    run(1, HOLD);
    run(6, UPWARD);
    expect(tiger.isClimbing).toBe(true);
    expect(tiger.position.y).toBeLessThan(3);
  });

  it('takes no thin trunk', () => {
    const { tiger, run, leap } = climber(0.1);
    leap();
    run(1, HOLD);
    expect(tiger.isClimbing).toBe(false);
  });
});
