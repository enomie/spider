import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const DT = 1 / 60;
const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

function watch(seconds: number, { walkAt = Infinity, motion = 1 } = {}) {
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3() });
  humanoid.setBackMotion(motion);
  return Array.from({ length: seconds / DT }, (_, i) => {
    humanoid.update(DT, { x: 0, z: i * DT < walkAt ? 0 : 1 });
    const poses = humanoid.pose();
    const of = (id: string) => poses[at(id)]!;
    const ahead = of('eyeLeft').end.clone().sub(of('eyeLeft').start);
    const nose = of('lowerJaw').end.clone().sub(of('lowerJaw').start);
    return {
      hip: of('pelvis').start.clone(),
      chest: of('chest').end.clone().sub(of('chest').start),
      look: Math.atan2(nose.x, nose.z),
      gaze: Math.atan2(ahead.x, ahead.z),
      toes: of('hindToesLeft').start.clone(),
      head: of('skull').end.clone(),
      /** how much higher the hip and the shoulder of the loaded side are */
      hipTilt: of('thighLeft').start.y - of('thighRight').start.y,
      shoulderTilt: of('upperArmLeft').start.y - of('upperArmRight').start.y,
    };
  });
}
type Sample = ReturnType<typeof watch>[number];
const range = (run: Sample[], of: (s: Sample) => number) => Math.max(...run.map(of)) - Math.min(...run.map(of));
const largest = (run: Sample[], of: (s: Sample) => Vector3) => Math.max(...run.slice(1).map((s, i) => of(s).distanceTo(of(run[i]!))));

describe('humanoid standing', () => {
  it('breathes, shifts its weight and looks around, its feet still', () => {
    const run = watch(30);
    expect(range(run, (s) => s.chest.z)).toBeGreaterThan(0.005);
    expect(range(run, (s) => s.hip.x)).toBeGreaterThan(0.05);
    expect(range(run, (s) => s.look)).toBeGreaterThan(0.6);
    expect(range(run, (s) => s.toes.x)).toBeLessThan(0.004);
    expect(range(run, (s) => s.toes.z)).toBeLessThan(0.004);
    // calmly: nothing snaps
    expect(largest(run, (s) => s.head)).toBeLessThan(0.01);
    // the eyes get there before the head
    expect(Math.max(...run.map((s) => Math.abs(s.gaze - s.look)))).toBeGreaterThan(0.15);
  });

  it('drops the hip of its free leg and keeps its shoulders level', () => {
    const run = watch(30);
    const loaded = run.filter((s) => Math.abs(s.hip.x) > 0.025);
    for (const s of loaded) expect(s.hipTilt * s.hip.x).toBeGreaterThan(0);
    expect(Math.max(...loaded.map((s) => Math.abs(s.shoulderTilt)))).toBeLessThan(0.012);
  });

  it('looks ahead again as it walks off', () => {
    const run = watch(14, { walkAt: 10 });
    const walking = run.slice(Math.round(12 / DT));
    expect(range(walking, (s) => s.look)).toBeLessThan(0.15);
    expect(Math.abs(walking.at(-1)!.look)).toBeLessThan(0.1);
    expect(largest(run, (s) => s.hip)).toBeLessThan(0.05);
  });

  it('holds still with the body motion turned off', () => {
    const run = watch(10, { motion: 0 }).slice(60);
    expect(range(run, (s) => s.head.x)).toBeLessThan(0.002);
    expect(range(run, (s) => s.head.y)).toBeLessThan(0.002);
  });
});

describe('a relaxed hand', () => {
  const pose = () => {
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3() });
    for (let i = 0; i < 2 / DT; i++) humanoid.update(DT, { x: 0, z: 0 });
    return humanoid.pose();
  };
  const way = (of: { start: Vector3; end: Vector3 }) => of.end.clone().sub(of.start).normalize();

  it('has its fingers a little curled toward the palm, the little finger most', () => {
    const poses = pose();
    const hand = poses[at('metacarpusLeft')]!;
    const bends = [1, 2, 3, 4].map((i) => way(hand).angleTo(way(poses[at(`frontTips${i}Left`)]!)));
    expect(bends[0]).toBeGreaterThan(0.2);
    expect(bends[3]).toBeLessThan(1.4);
    for (let i = 1; i < 4; i++) expect(bends[i]!).toBeGreaterThan(bends[i - 1]!);
    // the palm faces the thigh: a curled tip comes nearer the middle than a straight finger would
    const tip = poses[at('frontTips2Left')]!;
    expect(way(tip).x).toBeLessThan(way(hand).x - 0.1);
  });
});
