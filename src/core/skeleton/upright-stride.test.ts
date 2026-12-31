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

  /** a human over some seconds of walking or sprinting: pace, stride, beat, flight and where its hips are lowest */
  const measure = (isSprinting: boolean) => {
    let lifts = 0;
    let was = [false, false];
    let flying = 0;
    let frames = 0;
    const hips: { y: number; isFlying: boolean }[] = [];
    let from: Vector3 | undefined;
    let to = new Vector3();
    go('humanoid', isSprinting, ({ walker, segments }) => {
      const up = [walker.paws![2]!.isSwinging, walker.paws![3]!.isSwinging];
      lifts += up.filter((now, k) => now && !was[k]).length;
      was = up;
      const isFlying = up.every(Boolean);
      flying += Number(isFlying);
      frames++;
      const y = walker.pose()[segments.findIndex((s) => s.id === 'pelvis')]!.start.y;
      hips.push({ y, isFlying });
      from ??= walker.center.clone();
      to = walker.center.clone();
    });
    const seconds = frames * DT;
    const distance = to.distanceTo(from!);
    console.log('M', isSprinting, lifts, distance.toFixed(2), (frames * DT).toFixed(1), (flying / frames).toFixed(2), Math.min(...hips.map((h) => h.y)).toFixed(3), Math.max(...hips.map((h) => h.y)).toFixed(3));
    return { speed: distance / seconds, step: distance / lifts, cadence: (lifts / seconds) * 60, flight: flying / frames, hips };
  };

  it('a human walks in unhurried steps of a grown one', () => {
    const { speed, step, cadence } = measure(false);
    expect(speed).toBeCloseTo(1.35, 1);
    expect(step).toBeGreaterThan(0.62);
    expect(cadence).toBeLessThan(128);
  });

  it('a human sprints: far longer strides, mostly in the air', () => {
    const { speed, step, cadence, flight } = measure(true);
    expect(speed).toBeGreaterThan(6.5);
    expect(step).toBeGreaterThan(1.7);
    expect(cadence).toBeLessThan(250);
    expect(flight).toBeGreaterThan(0.45);
  });
});
