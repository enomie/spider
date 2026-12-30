import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { HUMANOID_ALL_FOURS_MOTION, HUMANOID_ON_ALL_FOURS } from '../../shared/skeleton/humanoid-all-fours';
import { createTestFloor } from '../../world/test-floor';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';

const DT = 1 / 60;
const segments = buildSkeleton(HUMANOID_ON_ALL_FOURS);
const at = (id: string) => segments.findIndex((segment) => segment.id === id);
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

const spawn = () => createLocomotion({ rapier: RAPIER, world, definition: HUMANOID_ON_ALL_FOURS, animal: HUMANOID_ALL_FOURS_MOTION, segments, anatomy: buildSkeleton(HUMANOID), position: new Vector3(0, 0, -30) });

describe('humanoid on all fours', () => {
  it('has the bones of the standing one', () => {
    expect(HUMANOID_ON_ALL_FOURS.segments.map((s) => [s.name, s.length])).toEqual(HUMANOID.segments.map((s) => [s.name, s.length]));
  });

  it('stands on its hands and feet, nothing through the ground, the knees off it', () => {
    const creature = spawn();
    for (let i = 0; i < 2 / DT; i++) creature.update(DT, { x: 0, z: 0 });
    const poses = creature.pose();
    for (const side of ['Left', 'Right']) {
      expect(poses[at(`frontToes${side}`)]!.start.y).toBeLessThan(0.08);
      expect(poses[at(`hindToes${side}`)]!.start.y).toBeLessThan(0.08);
      expect(poses[at(`shank${side}`)]!.start.y).toBeGreaterThan(0.1);
    }
    poses.forEach((pose, i) => expect(Math.min(pose.start.y, pose.end.y), segments[i]!.id).toBeGreaterThan(-0.04));
  });

  it.each([['walks', 0, false, 0.5], ['gallops', 0, true, 1.8]] as const)('%s ahead on all fours', (_name, _x, isSprinting, least) => {
    const creature = spawn();
    let from = 0;
    let lowest = Infinity;
    for (let i = 0; i < 4 / DT; i++) {
      creature.update(DT, { x: 0, z: 1, isSprinting });
      if (i === 120) from = creature.position.z;
      const poses = creature.pose();
      poses.forEach((pose) => (lowest = Math.min(lowest, pose.start.y, pose.end.y)));
    }
    expect((creature.position.z - from) / 2).toBeGreaterThan(least);
    expect(lowest).toBeGreaterThan(-0.06);
  });

  it('jumps off its feet and lands', () => {
    const creature = spawn();
    creature.charge();
    for (let i = 0; i < 40; i++) creature.update(DT, { x: 0, z: 0 });
    creature.release();
    let hasFlown = false;
    for (let i = 0; i < 3 / DT; i++) {
      creature.update(DT, { x: 0, z: 0 });
      hasFlown ||= creature.isAirborne;
    }
    expect(hasFlown).toBe(true);
    expect(creature.isAirborne).toBe(false);
  });
});
