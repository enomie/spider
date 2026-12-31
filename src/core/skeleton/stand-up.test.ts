import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { createTestWalker } from '../../app/test-animals';

const STILL = { x: 0, z: 0 };

describe('rearing up on the hind legs and coming down, standing', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid:all-fours'] as const)('by its own legs: %s', (animal) => {
    const { walker, segments } = createTestWalker(animal, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0,
    });
    const at = (id: string) => segments.findIndex((s) => s.id === id);
    let previous: Vector3[] = [];
    let jump = 0;
    let lowest = Infinity;
    const run = (seconds: number) => {
      let poses = walker.pose();
      for (let i = 0; i < seconds * 60; i++) {
        walker.update(1 / 60, STILL);
        poses = walker.pose();
        const now = poses.map((p) => p.end.clone());
        const size = poses[at('chest')]!.start.distanceTo(poses[at('pelvis')]!.start);
        previous.forEach((p, k) => { const d = p.distanceTo(now[k]!) / size; if (d > 0.15 && d > jump) console.log('J', animal, segments[k]!.id, d.toFixed(2), 'u', walker.upright!.toFixed(3), i); jump = Math.max(jump, d); });
        previous = now;
        lowest = Math.min(lowest, ...now.map((p) => p.y / size));
      }
      return poses;
    };
    const rise = (poses: ReturnType<typeof walker.pose>): number => {
      const way = poses[at('chest')]!.end.clone().sub(poses[at('pelvis')]!.start);
      return (Math.asin(way.y / way.length()) * 180) / Math.PI;
    };
    const down = run(1);
    const [flat, hand, foot] = [rise(down), down[at('frontToesLeft')]!.end.clone(), down[at('hindToesLeft')]!.end.clone()];
    jump = 0;
    walker.setUpright!(true);
    const up = run(3);
    expect(rise(up)).toBeGreaterThan(flat + 30);
    expect(up[at('frontToesLeft')]!.end.y).toBeGreaterThan(hand.y + up[at('chest')]!.start.distanceTo(up[at('pelvis')]!.start) * 0.3);
    expect(up[at('hindToesLeft')]!.end.distanceTo(foot)).toBeLessThan(foot.distanceTo(hand) * 0.2);
    walker.setUpright!(false);
    const back = run(3);
    expect(Math.abs(rise(back) - flat)).toBeLessThan(5);
    expect(back[at('frontToesLeft')]!.end.distanceTo(hand)).toBeLessThan(foot.distanceTo(hand) * 0.2);
    // in trunk lengths, from the rear end of the pelvis to the chest; that end stops short behind the hips
    // the trunk turns only once the hips rise, so that much faster: the head is what moves most
    expect(jump).toBeLessThan(0.18);
    expect(lowest).toBeGreaterThan(-0.05);
  });
});
