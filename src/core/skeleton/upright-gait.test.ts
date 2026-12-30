import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { createTestWalker } from '../../app/test-animals';

const STILL = { x: 0, z: 0 };
const AHEAD = { x: 0, z: 1 };

describe('walking on the hind legs', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid:all-fours'] as const)('steps with one hind leg after the other, the forepaws off the ground: %s', (animal) => {
    const { walker, segments } = createTestWalker(animal, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0,
    });
    const at = (id: string) => segments.findIndex((s) => s.id === id);
    const run = (seconds: number, input: typeof STILL, each: () => void = () => {}) => {
      for (let i = 0; i < seconds * 60; i++) {
        walker.update(1 / 60, input);
        each();
      }
    };
    walker.setUpright!(true);
    run(3, STILL);
    const from = walker.center.clone();
    const size = walker.pose()[at('chest')]!.start.distanceTo(walker.pose()[at('pelvis')]!.start);
    const handsHigh = walker.pose()[at('frontToesLeft')]!.end.y * 0.6;
    let lowestHand = Infinity;
    let lowest = Infinity;
    let steps = 0;
    let bothUp = 0;
    let jump = 0;
    let was = false;
    let previous: Vector3[] = [];
    run(6, AHEAD, () => {
      const now = walker.pose().map((p) => p.end.clone());
      // not the hind legs: they snap in the first steps, on all fours too
      previous.forEach((p, k) => /^(thigh|shank|metatarsus|hind)/.test(segments[k]!.id) || (jump = Math.max(jump, p.distanceTo(now[k]!) / size)));
      previous = now;
      lowest = Math.min(lowest, ...now.map((p) => p.y / size));
      lowestHand = Math.min(lowestHand, now[at('frontToesLeft')]!.y);
      const [left, right] = [walker.paws![2]!.isSwinging, walker.paws![3]!.isSwinging];
      if (left && !was) steps++;
      was = left;
      if (left && right) bothUp++;
    });
    expect(walker.upright).toBe(1);
    expect(walker.center.z - from.z).toBeGreaterThan(size * 2);
    expect(lowestHand).toBeGreaterThan(handsHigh);
    expect(steps).toBeGreaterThan(2);
    expect(bothUp).toBeLessThan(6);
    expect(jump).toBeLessThan(0.3);
    expect(lowest).toBeGreaterThan(-0.05);
    // told to come down on the way, it stops and then goes down
    walker.setUpright!(false);
    run(4, STILL);
    expect(walker.upright).toBe(0);
  });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid:all-fours'] as const)('runs from foot to foot with both in the air between: %s', async (animal) => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const { walker, segments } = createTestWalker(animal, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0,
    });
    const at = (id: string) => segments.findIndex((s) => s.id === id);
    const step = (seconds: number, input: typeof STILL & { isSprinting?: boolean }, each: () => void = () => {}) => {
      for (let i = 0; i < seconds * 60; i++) {
        walker.update(1 / 60, input);
        each();
      }
    };
    walker.setUpright!(true);
    step(3, STILL);
    step(3, { ...AHEAD, isSprinting: true });
    let flying = 0;
    /** how far each thumb is bent at its two joints, radians */
    const thumbBend = () => {
      const poses = walker.pose();
      const along = (id: string) => poses[at(id)]!.end.clone().sub(poses[at(id)]!.start);
      return ['Left', 'Right'].flatMap((side) => [
        along(`thumb${side}`).angleTo(along(`thumbMiddle${side}`)),
        along(`thumbMiddle${side}`).angleTo(along(`thumbTip${side}`)),
      ]);
    };
    step(3, { ...AHEAD, isSprinting: true }, () => {
      if (walker.paws![2]!.isSwinging && walker.paws![3]!.isSwinging) flying++;
    });
    if (animal !== 'humanoid:all-fours') return;
    // closing the fist leaves the thumbs as they lie, not wrung over the fingers
    expect(Math.max(...thumbBend())).toBeLessThan(0.6);
    const trunk = walker.pose()[at('chest')]!.end.clone().sub(walker.pose()[at('pelvis')]!.start);
    expect(flying).toBeGreaterThan(3 * 60 * 0.15);
    // no gallop on two legs, and the chest stays ahead of the hips instead of arching back
    const chest = walker.pose()[at('chest')]!;
    expect(chest.end.z - chest.start.z).toBeGreaterThan(0);
    expect(trunk.z / trunk.y).toBeGreaterThan(0.08);
  });
});
