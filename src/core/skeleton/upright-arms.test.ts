import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';

const DT = 1 / 60;

describe('the arms of a human going upright, swung in the beat of its strides', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  /** each frame of going ahead: how far ahead the upper arms point, radians, how bent the elbows are, and the landings */
  const go = (isSprinting: boolean) => {
    const { walker, segments } = createTestWalker('humanoid', { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    for (let i = 0; i < 180; i++) walker.update(DT, { x: 0, z: 0 });
    const frames: { left: number; right: number; bend: number; isLanding: boolean }[] = [];
    let was = false;
    for (let i = 0; i < 600; i++) {
      walker.update(DT, { x: 0, z: 1, isSprinting });
      const poses = walker.pose();
      const way = (id: string) => poses[segments.findIndex((s) => s.id === id)]!.end.clone().sub(poses[segments.findIndex((s) => s.id === id)]!.start).normalize();
      const ahead = (id: string) => Math.atan2(way(id).z, -way(id).y);
      const isSwinging = walker.paws![2]!.isSwinging;
      if (i >= 240) frames.push({ left: ahead('upperArmLeft'), right: ahead('upperArmRight'), bend: way('upperArmLeft').angleTo(way('forearmLeft')), isLanding: was && !isSwinging });
      was = isSwinging;
    }
    return frames;
  };

  it.each([['walking', false, 1.2], ['sprinting', true, 2.2]] as const)('%s: against the legs, alike on both sides, elbows within bounds', (_, isSprinting, swing) => {
    const frames = go(isSprinting);
    const lefts = frames.map((f) => f.left);
    const [low, high] = [Math.min(...lefts), Math.max(...lefts)];
    expect(high - low).toBeGreaterThan(0.4);
    expect(high - low).toBeLessThan(swing);
    // one forward as far as the other is back
    for (const { left, right } of frames) expect(left + right).toBeCloseTo(low + high, 0);
    // as its left foot comes down, the left arm is back
    const landings = frames.filter((f) => f.isLanding);
    expect(landings.length).toBeGreaterThan(3);
    for (const { left } of landings) expect((left - low) / (high - low)).toBeLessThan(0.25);
    expect(Math.max(...frames.map((f) => f.bend))).toBeLessThan(1.75);
  });
});
