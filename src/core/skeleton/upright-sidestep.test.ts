import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';
import type { MoveInput } from '../move-input';

const DT = 1 / 60;
const ANIMALS = ['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const;
const facing = (angle: number) => ({ facing: { x: Math.sin(angle), z: Math.cos(angle) }, isFacingView: true });

describe('feet on the hind legs, going aside and turning', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  /** how the hind feet lie in the body over some seconds of `input`, in the width they stand apart at rest */
  const watch = (animal: (typeof ANIMALS)[number], input: (seconds: number) => MoveInput) => {
    const { walker } = createTestWalker(animal, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    walker.setUpright!(true);
    for (let i = 0; i < 240; i++) walker.update(DT, { x: 0, z: 0 });
    const local = () => [2, 3].map((k) => walker.paws![k]!.point.clone().sub(walker.center).applyAxisAngle(new Vector3(0, 1, 0), -walker.heading));
    const [left, right] = local();
    const width = left!.x - right!.x;
    let bothUp = 0;
    let narrowest = Infinity;
    let widest = 0;
    for (let i = 0; i < 360; i++) {
      walker.update(DT, input(i * DT));
      walker.pose();
      if (i < 60) continue;
      const [l, r] = local();
      if (walker.paws![2]!.isSwinging && walker.paws![3]!.isSwinging) bothUp++;
      narrowest = Math.min(narrowest, (l!.x - r!.x) / width);
      widest = Math.max(widest, (l!.x - r!.x) / width);
    }
    return { bothUp, narrowest, widest };
  };

  describe.each([['aside', 1, 0], ['slantwise', 0.71, 0.71]] as const)('going %s', (_, x, z) => {
    it.each(ANIMALS)('%s: one foot is always down, and they never cross', (animal) => {
      const { bothUp, narrowest, widest } = watch(animal, () => ({ x, z, ...facing(0) }));
      expect(bothUp).toBeLessThan(6);
      expect(narrowest).toBeGreaterThan(0.4);
      expect(widest).toBeLessThan(4);
    });
  });

  it.each(ANIMALS)('%s turning as it walks: the feet never cross', (animal) => {
    const { narrowest } = watch(animal, (t) => ({ x: Math.sin(t * 1.5), z: Math.cos(t * 1.5), ...facing(t * 1.5) }));
    expect(narrowest).toBeGreaterThan(0.2);
  });

  it('a planted foot of a human does not swivel on the ground as the body turns', () => {
    const { walker, segments } = createTestWalker('humanoid', { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    for (let i = 0; i < 180; i++) walker.update(DT, { x: 0, z: 0 });
    const toes = segments.findIndex((s) => s.id === 'hindToesLeft');
    let last: number | undefined;
    let worst = 0;
    for (let i = 0; i < 360; i++) {
      walker.update(DT, { x: Math.sin(i * DT * 1.5), z: Math.cos(i * DT * 1.5), ...facing(i * DT * 1.5) });
      const { start, end } = walker.pose()[toes]!;
      const way = Math.atan2(end.x - start.x, end.z - start.z);
      if (!walker.paws![2]!.isSwinging && last !== undefined) worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(way - last), Math.cos(way - last))));
      last = walker.paws![2]!.isSwinging ? undefined : way;
    }
    expect(worst).toBeLessThan(0.005);
  });
});
