import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';

const DT = 1 / 60;

describe('the arms of a human leaping upright', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  /** how far ahead the upper arms point each frame, radians, and the hind feet ahead of each other, meters */
  const jump = (isRunning: boolean) => {
    const { walker, segments } = createTestWalker('humanoid', { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    const input = { x: 0, z: isRunning ? 1 : 0, isSprinting: isRunning };
    const frames: { left: number; right: number; feet: number; isAirborne: boolean }[] = [];
    for (let i = 0; i < 480; i++) {
      if (i === 270) walker.charge();
      if (i === 300) walker.release();
      walker.update(DT, i < 180 ? { x: 0, z: 0 } : input);
      const poses = walker.pose();
      const at = (id: string) => poses[segments.findIndex((s) => s.id === id)]!;
      const ahead = (id: string) => {
        const way = at(id).end.clone().sub(at(id).start).normalize();
        return Math.atan2(way.z, -way.y);
      };
      frames.push({ left: ahead('upperArmLeft'), right: ahead('upperArmRight'), feet: at('hindToesLeft').end.z - at('hindToesRight').end.z, isAirborne: walker.isAirborne });
    }
    const flight = frames.filter((f) => f.isAirborne);
    return { frames, flight };
  };

  /** the most either arm turns in one frame, once it goes */
  const fastest = (frames: { left: number; right: number }[]) =>
    Math.max(...frames.slice(181).map((f, i) => Math.max(Math.abs(f.left - frames[i + 180]!.left), Math.abs(f.right - frames[i + 180]!.right))));

  it('from standing: both drive up and forward, then come down again for the landing', () => {
    const { frames, flight } = jump(false);
    const both = flight.map((f) => Math.min(f.left, f.right));
    expect(Math.max(...both)).toBeGreaterThan(1);
    expect(both.at(-1)!).toBeLessThan(Math.max(...both) - 0.4);
    expect(Math.max(...flight.map((f) => Math.abs(f.left - f.right)))).toBeLessThan(0.2);
    expect(Math.abs(frames.at(-1)!.left)).toBeLessThan(0.3);
    expect(fastest(frames)).toBeLessThan(0.3);
  });

  it('out of a run: the arm across from the leading leg drives ahead', () => {
    const { frames, flight } = jump(true);
    const early = flight[Math.floor(flight.length / 3)]!;
    expect(Math.abs(early.left - early.right)).toBeGreaterThan(1);
    expect(Math.sign(early.left - early.right)).toBe(-Math.sign(early.feet));
    expect(fastest(frames)).toBeLessThan(0.3);
  });
});
