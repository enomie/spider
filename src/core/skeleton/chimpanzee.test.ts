import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../../shared/skeleton/chimpanzee-motion';
import { createLocomotion } from './locomotion';
import { buildSkeleton, computePose, levelPitch, measureGroundOffset } from './skeleton';

const DT = 1 / 60;
const segments = buildSkeleton(CHIMPANZEE);
const at = (id: string) => segments.findIndex((s) => s.id === id);
const lengthOf = (...ids: string[]) => ids.reduce((sum, id) => sum + segments[at(id)]!.definition.length, 0);

/** the chimpanzee standing on level ground */
function stand() {
  const pitch = levelPitch(segments);
  const heading = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch);
  const poses = computePose(segments, {}, new Vector3(0, CHIMPANZEE.rootHeight, 0), heading);
  const lift = measureGroundOffset(segments, poses, () => 0);
  for (const pose of poses) for (const point of [pose.start, pose.end]) point.y += lift;
  return { pitch, poses };
}

describe('chimpanzee skeleton', () => {
  it('has longer arms than legs, no tail and no claws of a tail to carry', () => {
    expect(lengthOf('upperArmLeft', 'forearmLeft')).toBeGreaterThan(lengthOf('thighLeft', 'shankLeft') * 1.05);
    expect(segments.some((s) => s.definition.part === 'tail')).toBe(false);
  });

  it('stands on knuckles and soles with its back rising to the shoulders', () => {
    const { pitch, poses } = stand();
    // the skeleton stands level by itself: the body is hardly tipped to reach the ground
    expect(Math.abs(pitch)).toBeLessThan(0.12);
    const shoulder = poses[at('upperArmLeft')]!.start.y;
    const hip = poses[at('thighLeft')]!.start.y;
    expect(shoulder).toBeGreaterThan(hip + 0.12);
    for (const id of ['frontTips1Left', 'frontTips4Left', 'hindTips1Left', 'thumbTipLeft']) {
      expect(poses[at(id)]!.end.y, id).toBeGreaterThan(-0.005);
    }
    // the wrist stands high over the knuckles, the heel rests near the ground
    expect(poses[at('metacarpusLeft')]!.start.y).toBeGreaterThan(0.1);
    expect(poses[at('metatarsusLeft')]!.start.y).toBeLessThan(0.11);
  });

  it('is as large and heavy as a chimpanzee', () => {
    const { poses } = stand();
    const top = Math.max(...poses.map((p) => p.end.y));
    expect(top).toBeGreaterThan(0.75);
    expect(top).toBeLessThan(1.15);
    const mass = segments.reduce((sum, s) => sum + s.definition.mass, 0);
    expect(mass).toBeGreaterThan(35);
    expect(mass).toBeLessThan(65);
  });
});

describe('chimpanzee knuckle walking', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  it('walks on all fours, knuckles down, elbows behind the hands', () => {
    const chimp = createLocomotion({ rapier: RAPIER, world, definition: CHIMPANZEE, animal: CHIMPANZEE_MOTION, segments, position: new Vector3() });
    const run = Array.from({ length: 5 / DT }, () => {
      chimp.update(DT, { x: 0, z: 1 });
      const poses = chimp.pose();
      return {
        z: chimp.center.z,
        swinging: chimp.paws.map((p) => p.isSwinging),
        knuckles: ['frontToesLeft', 'frontToesRight'].map((id) => poses[at(id)]!.start.y),
        soles: ['hindToesLeft', 'hindToesRight'].map((id) => poses[at(id)]!.start.y),
        shoulder: poses[at('upperArmLeft')]!.start.clone(),
        hip: poses[at('thighLeft')]!.start.clone(),
        heel: poses[at('metatarsusLeft')]!.start.y,
      };
    }).slice(60);
    expect(run.at(-1)!.z - run[0]!.z).toBeGreaterThan(2);
    for (const s of run) {
      expect(s.shoulder.y).toBeGreaterThan(s.hip.y + 0.08);
      s.knuckles.forEach((y, i) => !s.swinging[i] && expect(Math.abs(y - 0.028)).toBeLessThan(0.02));
      s.soles.forEach((y, i) => !s.swinging[i + 2] && expect(Math.abs(y - 0.025)).toBeLessThan(0.02));
      if (!s.swinging[2]) expect(s.heel).toBeLessThan(0.16);
    }
  });
});
