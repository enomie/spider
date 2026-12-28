import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { TIGER } from '../../shared/skeleton/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton, computePose, levelPitch, measureGroundOffset } from './skeleton';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';

const DT = 1 / 60;
const segments = buildSkeleton(TIGER);
const indexOf = (id: string) => segments.findIndex((s) => s.id === id);
const TRUNK = 40;

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [{ size: [0.45, 8], position: [TRUNK, 4, 5] }]);
  world.step();
});

/** walks forward and returns the poses at the end, and the most the front tips of the left paw were bent, radians */
function walk(lane: number, seconds: number) {
  const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments, position: new Vector3(lane, 0, 0) });
  let curl = 0;
  let poses = tiger.pose();
  for (let tick = 0; tick < seconds / DT; tick++) {
    tiger.update(DT, { x: 0, z: 1 });
    poses = tiger.pose();
    const base = poses[indexOf('frontToesLeft')]!.orientation;
    if (!tiger.paws[0]!.isSwinging) curl = Math.max(curl, base.angleTo(poses[indexOf('frontTips2Left')]!.orientation));
  }
  return { poses, curl };
}

describe('tiger digits', () => {
  it('has four toes side by side on every paw', () => {
    const origin = new Vector3(0, TIGER.rootHeight, 0);
    const heading = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), levelPitch(segments));
    const poses = computePose(segments, {}, origin, heading);
    const lift = measureGroundOffset(segments, poses, () => 0);
    for (const end of ['front', 'hind']) {
      for (const side of ['Left', 'Right']) {
        const tips = [1, 2, 3, 4].map((n) => poses[indexOf(`${end}Tips${n}${side}`)]!.end);
        for (const tip of tips.slice(1)) expect(tip.distanceTo(tips[tips.indexOf(tip) - 1]!)).toBeGreaterThan(0.015);
        // on the floor, not in it and not over it
        for (const tip of tips) expect(Math.abs(tip.y + lift - 0.012)).toBeLessThan(0.012);
      }
    }
  });

  it('has toes and a thumb of two bones on every paw', () => {
    for (const id of ['frontDigit1', 'frontTips4', 'hindDigit1', 'hindTips4', 'thumb', 'thumbTip', 'hindThumb', 'hindThumbTip']) {
      for (const side of ['Left', 'Right']) expect(indexOf(`${id}${side}`), id).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps the digits on the paw, the thumbs off the ground', () => {
    const { poses } = walk(0, 2);
    for (const side of ['Left', 'Right']) {
      expect(poses[indexOf(`frontDigit2${side}`)]!.start.distanceTo(poses[indexOf(`frontToes${side}`)]!.end)).toBeLessThan(0.04);
      expect(poses[indexOf(`thumbTip${side}`)]!.end.y).toBeGreaterThan(0.01);
      expect(poses[indexOf(`hindThumbTip${side}`)]!.end.y).toBeGreaterThan(0.01);
    }
  });

  it('lies flat on the floor and grips on a trunk', () => {
    expect(walk(0, 2).curl).toBeLessThan(0.1);
    expect(walk(TRUNK, 9).curl).toBeGreaterThan(0.5);
  });
});
