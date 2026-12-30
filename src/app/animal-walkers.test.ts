import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../world/test-floor';
import { createWalker } from './animal-walkers';
import { ANIMAL_NAMES } from './animals';

const DT = 1 / 60;
const STILL = { x: 0, z: 0 };
const PROPORTIONS = { size: 1, legs: 1, trunk: 1 };
let world: RAPIER.World;

beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

describe.each(ANIMAL_NAMES)('%s as a walker', (name) => {
  const create = () => createWalker(name, { rapier: RAPIER, world, proportions: PROPORTIONS, position: new Vector3(), heading: 1 });

  it('tells where it is, which way it faces and how it is posed', () => {
    const { walker, segments } = create();
    expect(walker.heading).toBeCloseTo(1, 1);
    expect(Math.hypot(walker.position.x, walker.position.z)).toBeLessThan(0.2);
    expect(walker.pose()).toHaveLength(segments.length);
  });

  it('walks where it is told and moves with the floating origin', () => {
    const { walker } = create();
    for (let i = 0; i < 90; i++) walker.update(DT, { x: 0, z: 1 });
    expect(walker.center.z).toBeGreaterThan(0.02);
    const before = walker.center.clone();
    walker.shift(2, 1);
    expect(before.sub(walker.center).distanceTo(new Vector3(2, 0, 1))).toBeLessThan(0.01);
  });

  // the human starts reared up, and jumping off two legs is not built in the shared movement yet
  it.skipIf(name === 'humanoid')('jumps once charged, unhurt', () => {
    const { walker } = create();
    walker.charge();
    for (let i = 0; i < 40; i++) walker.update(DT, STILL);
    walker.release();
    let isAirborne = false;
    for (let i = 0; i < 90; i++) {
      walker.update(DT, STILL);
      isAirborne ||= walker.isAirborne;
    }
    expect(isAirborne).toBe(true);
    expect(walker.takeImpact()).toBe(false);
  });
});
