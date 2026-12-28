import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const DT = 1 / 60;
const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);
/** the face of the only wall */
const FACE = 12;

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [{ size: [3, 3, 0.5], position: [20, 1.5, FACE + 0.25] }]);
  world.step();
});

function move(runSpeed: number, seconds: number, { x = 0, stopAt = Infinity, isSprinting = true } = {}) {
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(x, 0, 0) });
  humanoid.setRunSpeed(runSpeed);
  return Array.from({ length: seconds / DT }, (_, i) => {
    humanoid.update(DT, { x: 0, z: i * DT < stopAt ? 1 : 0, isSprinting });
    const poses = humanoid.pose();
    const of = (id: string) => poses[at(id)]!;
    const bone = (id: string) => of(id).end.clone().sub(of(id).start);
    return {
      z: humanoid.position.z,
      speed: humanoid.speed,
      swinging: humanoid.feet.map((foot) => foot.isSwinging),
      toes: ['Left', 'Right'].map((side) => of(`hindToes${side}`).start.clone()),
      hip: of('thighLeft').start.y,
      elbow: bone('upperArmLeft').angleTo(bone('forearmLeft')),
      lean: of('chest').end.z - of('pelvis').start.z,
    };
  });
}
type Sample = ReturnType<typeof move>[number];

const mean = (run: Sample[], of: (s: Sample) => number) => run.reduce((sum, s) => sum + of(s), 0) / run.length;
const isFlying = (s: Sample) => s.swinging.every(Boolean);
const share = (run: Sample[]) => run.filter(isFlying).length / run.length;
/** how far the planted balls of the feet move between two frames, the most */
const slide = (run: Sample[]) => Math.max(...run.slice(1).flatMap((s, i) =>
  [0, 1].map((k) => (s.swinging[k] || run[i]!.swinging[k] ? 0 : Math.hypot(s.toes[k]!.x - run[i]!.toes[k]!.x, s.toes[k]!.z - run[i]!.toes[k]!.z)))));

describe('humanoid running', () => {
  it.each([3, 6])('runs at %d meters per second with both feet off the ground in between', (speed) => {
    const run = move(speed, 6).slice(150);
    expect(run.at(-1)!.speed).toBeCloseTo(speed, 1);
    expect(share(run)).toBeGreaterThan(0.15);
    expect(share(run)).toBeLessThan(0.55);
    expect(slide(run)).toBeLessThan(0.04);
    for (const s of run) for (const toe of s.toes) expect(toe.y).toBeGreaterThan(0.005);
    // highest in flight, lowest over the standing foot
    expect(mean(run.filter(isFlying), (s) => s.hip)).toBeGreaterThan(mean(run.filter((s) => !isFlying(s)), (s) => s.hip) + 0.015);
  });

  it('walks without a flight phase and without Shift', () => {
    const run = move(6, 4, { isSprinting: false }).slice(60);
    expect(run.at(-1)!.speed).toBeLessThan(1.5);
    expect(share(run)).toBe(0);
  });

  it('bends its arms and leans forward, more the faster', () => {
    const [walking, running, sprinting] = [move(6, 5, { isSprinting: false }), move(3, 5), move(6, 5)].map((run) => run.slice(150));
    expect(mean(running!, (s) => s.elbow)).toBeGreaterThan(mean(walking!, (s) => s.elbow) + 0.7);
    expect(mean(running!, (s) => s.lean)).toBeGreaterThan(mean(walking!, (s) => s.lean) + 0.03);
    expect(mean(sprinting!, (s) => s.lean)).toBeGreaterThan(mean(running!, (s) => s.lean) + 0.02);
  });

  it('comes to rest from a sprint with its feet together', () => {
    const run = move(6, 6, { stopAt: 2.5 });
    const last = run.at(-1)!;
    expect(last.speed).toBe(0);
    expect(last.swinging).toEqual([false, false]);
    expect(Math.abs(last.toes[0]!.z - last.toes[1]!.z)).toBeLessThan(0.12);
  });

  it('stops before a wall out of a sprint', () => {
    const last = move(6, 7, { x: 20 }).at(-1)!;
    expect(last.z).toBeGreaterThan(FACE - 1.2);
    expect(last.z).toBeLessThan(FACE - 0.2);
  });
});
