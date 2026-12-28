import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { TIGER } from '../../shared/skeleton/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';

const segments = buildSkeleton(TIGER);
const at = (id: string) => segments.findIndex((s) => s.id === id);

interface Tick {
  isFrontDown: boolean;
  isHindDown: boolean;
  /** shoulders above hips, meters */
  rise: number;
  chest: Vector3;
  hips: Vector3;
}

let ticks: Tick[];
let standing: Tick;

beforeAll(async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments });
  const sample = (): Tick => {
    const poses = tiger.pose();
    const chest = poses[at('chest')]!.end;
    const [left, right, hindLeft, hindRight] = tiger.paws;
    return {
      isFrontDown: !left!.isSwinging || !right!.isSwinging,
      isHindDown: !hindLeft!.isSwinging || !hindRight!.isSwinging,
      rise: chest.y - poses[at('pelvis')]!.start.y,
      chest: chest.clone(),
      hips: poses[at('pelvis')]!.start.clone(),
    };
  };
  const step = (): Tick => {
    tiger.update(1 / 60, { x: 0, z: 0 });
    return sample();
  };
  for (let i = 0; i < 30; i++) step();
  tiger.charge();
  for (let i = 0; i < 40; i++) standing = step();
  tiger.release(new Vector3(0, 0, 2.5), new Vector3(0, 1, 0));
  ticks = Array.from({ length: 150 }, step);
});

const first = (test: (t: Tick) => boolean, from = 0) => ticks.findIndex((t, i) => i >= from && test(t));

describe('tiger leaping', () => {
  it('lifts the forepaws first and pushes off with the hind legs', () => {
    const frontOff = first((t) => !t.isFrontDown);
    const hindOff = first((t) => !t.isHindDown);
    expect(frontOff).toBeGreaterThanOrEqual(0);
    expect(hindOff - frontOff).toBeGreaterThanOrEqual(5);
    expect(ticks[hindOff - 1]!.rise - standing.rise).toBeGreaterThan(0.2);
  });

  it('lands on the forepaws first, nose down, and brings the hind legs after', () => {
    const air = first((t) => !t.isFrontDown && !t.isHindDown);
    const frontOn = first((t) => t.isFrontDown, air);
    const hindOn = first((t) => t.isHindDown, air);
    expect(frontOn).toBeGreaterThan(air);
    expect(hindOn - frontOn).toBeGreaterThanOrEqual(5);
    expect(ticks[frontOn]!.rise - standing.rise).toBeLessThan(-0.1);
  });

  it('moves without a jerk and ends standing', () => {
    const steps = ticks.slice(1).map((t, i) => t.chest.distanceTo(ticks[i]!.chest));
    expect(Math.max(...steps)).toBeLessThan(0.2);
    expect(ticks.at(-1)!.isFrontDown && ticks.at(-1)!.isHindDown).toBe(true);
    expect(ticks.at(-1)!.chest.z).toBeGreaterThan(2);
  });

  it('springs out of the crouch without a snap or a halt', () => {
    const run = [standing, ...ticks.slice(0, 24)];
    for (const part of ['chest', 'hips'] as const) {
      const moves = run.slice(1).map((t, i) => t[part].clone().sub(run[i]![part]));
      const changes = moves.slice(1).map((m, i) => m.distanceTo(moves[i]!));
      expect(Math.max(...changes)).toBeLessThan(0.04);
    }
  });

  it('comes down into its legs without a break in the frame', () => {
    const touch = first((t) => t.isFrontDown, first((t) => !t.isFrontDown && !t.isHindDown));
    for (const part of ['chest', 'hips'] as const) {
      const run = ticks.slice(touch - 4, touch + 14);
      const moves = run.slice(1).map((t, i) => t[part].clone().sub(run[i]![part]));
      const changes = moves.slice(1).map((m, i) => m.distanceTo(moves[i]!));
      expect(Math.max(...changes)).toBeLessThan(0.045);
    }
  });
});
