import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';

const DT = 1 / 60;

describe('strides on the hind legs', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  /** rears up, goes ahead, and tells each frame of the last seconds */
  const go = (animal: 'gecko' | 'tiger' | 'chimpanzee' | 'humanoid', isSprinting: boolean, each: (frame: ReturnType<typeof create>) => void) => {
    const made = create(animal);
    made.walker.setUpright!(true);
    for (let i = 0; i < 180; i++) made.walker.update(DT, { x: 0, z: 0 });
    for (let i = 0; i < 480; i++) {
      made.walker.update(DT, { x: 0, z: 1, isSprinting });
      if (i >= 180) each(made);
    }
  };
  const create = (animal: 'gecko' | 'tiger' | 'chimpanzee' | 'humanoid') =>
    createTestWalker(animal, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });

  it.each((['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const).flatMap((animal) => [[animal, 'walking', false], [animal, 'running', true]] as const))(
    '%s %s: left and right leave the ground at even intervals', (animal, _, isSprinting) => {
      const lifts: number[] = [];
      let was = [false, false];
      let frame = 0;
      go(animal, isSprinting, ({ walker }) => {
        const now = [walker.paws![2]!.isSwinging, walker.paws![3]!.isSwinging];
        if (now.some((up, k) => up && !was[k])) lifts.push(frame);
        was = now;
        frame++;
      });
      const gaps = lifts.slice(2).map((at, i) => at - lifts[i + 1]!);
      expect(gaps.length).toBeGreaterThan(4);
      expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.25);
    });

  /** of the left foot of a human: how high ankle and tip of the toes are, and whether it swings */
  const foot = (isSprinting: boolean) => {
    const frames: { ankle: number; toe: number; knee: number; isSwinging: boolean }[] = [];
    go('humanoid', isSprinting, ({ walker, segments }) => {
      const poses = walker.pose();
      const at = (id: string) => poses[segments.findIndex((s) => s.id === id)]!;
      frames.push({ ankle: at('metatarsusLeft').start.y, toe: at('hindToesLeft').end.y, knee: at('shankLeft').start.y, isSwinging: walker.paws![2]!.isSwinging });
    });
    return frames;
  };

  it('a walking foot lands toes up, lies flat and pushes off with its heel up', () => {
    const frames = foot(false);
    const landings = frames.flatMap((f, i) => (i > 0 && !f.isSwinging && frames[i - 1]!.isSwinging ? [i] : []));
    for (const [n, from] of landings.slice(0, -1).entries()) {
      const stance = frames.slice(from, landings[n + 1]!).filter((f) => !f.isSwinging);
      const middle = stance[Math.floor(stance.length / 2)]!;
      expect(stance[0]!.toe - middle.toe).toBeGreaterThan(0.015);
      expect(stance.at(-1)!.ankle - middle.ankle).toBeGreaterThan(0.04);
    }
  });

  it('a running heel does not fold up to the seat', () => {
    const frames = foot(true);
    expect(Math.max(...frames.map((f) => f.ankle - f.knee))).toBeLessThan(0);
  });
});
