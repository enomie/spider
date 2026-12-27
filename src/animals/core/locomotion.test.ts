import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createTiger, TIGER } from '../shared/tiger';
import { createLocomotion, type GroundProbe } from './locomotion';
import { buildSkeleton, resize } from './skeleton';

const DT = 1 / 60;
const AHEAD = { x: 0, z: 1 };
const STILL = { x: 0, z: 0 };
const segments = buildSkeleton(TIGER);
const level: GroundProbe = () => 0;
const hillHeight = (z: number) => 0.7 * Math.exp(-((z - 6) ** 2) / 5);
const hill: GroundProbe = (_, z) => hillHeight(z);

/** walks and reports the worst of what has to hold on every tick */
function walk(probe: GroundProbe, seconds: number, input = AHEAD) {
  const tiger = createLocomotion(TIGER, segments, probe);
  let miss = 0;
  let slip = 0;
  let fewestDown = 4;
  const planted = new Map<string, Vector3>();
  for (let tick = 0; tick < seconds / DT; tick++) {
    tiger.update(DT, input);
    const poses = tiger.pose();
    let down = 0;
    for (const paw of tiger.paws) {
      const toe = poses[paw.chain.toes]!.start;
      miss = Math.max(miss, toe.distanceTo(paw.point));
      if (paw.isSwinging) planted.delete(paw.name);
      else {
        down++;
        const before = planted.get(paw.name);
        if (before) slip = Math.max(slip, toe.distanceTo(before));
        else planted.set(paw.name, toe.clone());
      }
    }
    fewestDown = Math.min(fewestDown, down);
  }
  return { tiger, miss, slip, fewestDown };
}

describe('tiger walking', () => {
  it('walks without sliding its paws', () => {
    const { tiger, miss, slip, fewestDown } = walk(level, 8);
    expect(tiger.position.z).toBeGreaterThan(6.5);
    expect(miss).toBeLessThan(0.02);
    expect(slip).toBeLessThan(0.02);
    expect(fewestDown).toBeGreaterThanOrEqual(2);
  });

  it('crosses a hill on its paws', () => {
    const { tiger, miss, slip } = walk(hill, 12);
    expect(tiger.position.z).toBeGreaterThan(10);
    expect(miss).toBeLessThan(0.03);
    expect(slip).toBeLessThan(0.03);
  });

  it('turns toward where it is sent', () => {
    const { tiger, miss } = walk(level, 6, { x: 1, z: 0 });
    expect(tiger.heading).toBeCloseTo(Math.PI / 2, 1);
    expect(tiger.position.x).toBeGreaterThan(2.5);
    // tight turns are the hardest on the legs: a little give there
    expect(miss).toBeLessThan(0.06);
  });

  it('comes to stand with its paws still', () => {
    const { tiger } = walk(level, 4);
    for (let tick = 0; tick < 4 / DT; tick++) tiger.update(DT, STILL);
    expect(tiger.isStanding).toBe(true);
    const before = tiger.paws.map((p) => p.point.clone());
    for (let tick = 0; tick < 1 / DT; tick++) tiger.update(DT, STILL);
    tiger.paws.forEach((paw, i) => expect(paw.point.distanceTo(before[i]!)).toBe(0));
  });

  it('keeps its paws through an origin shift', () => {
    const { tiger } = walk(level, 2);
    const before = tiger.pose();
    tiger.shift(100, -50);
    const after = tiger.pose();
    after.forEach((pose, i) => expect(pose.end.distanceTo(before[i]!.end.clone().add(new Vector3(-100, 0, 50)))).toBeCloseTo(0));
  });

  /** how far a point of the trunk strays up and down and sideways while walking straight */
  function sway(backMotion: number) {
    const tiger = createLocomotion(TIGER, segments, level);
    tiger.setBackMotion(backMotion);
    const points = { head: 'skull', shoulders: 'chest', hips: 'lowerBack' } as const;
    const ranges = Object.fromEntries(
      Object.keys(points).map((key) => [key, { y: [Infinity, -Infinity], x: [Infinity, -Infinity] }]),
    ) as Record<keyof typeof points, { y: [number, number]; x: [number, number] }>;
    let slip = 0;
    for (let tick = 0; tick < 8 / DT; tick++) {
      tiger.update(DT, AHEAD);
      const poses = tiger.pose();
      for (const paw of tiger.paws) slip = Math.max(slip, poses[paw.chain.toes]!.start.distanceTo(paw.point));
      if (tick < 3 / DT) continue;
      for (const [key, id] of Object.entries(points)) {
        const range = ranges[key as keyof typeof points];
        const { x, y } = poses[segments.findIndex((s) => s.id === id)]!.start;
        range.y = [Math.min(range.y[0], y), Math.max(range.y[1], y)];
        range.x = [Math.min(range.x[0], x), Math.max(range.x[1], x)];
      }
    }
    const size = ([min, max]: [number, number]) => max - min;
    return {
      slip,
      head: size(ranges.head.y) + size(ranges.head.x),
      shoulders: size(ranges.shoulders.y) + size(ranges.shoulders.x),
      hips: size(ranges.hips.y) + size(ranges.hips.x),
    };
  }

  it('moves hips and shoulders but keeps the head steady', () => {
    const moving = sway(1);
    const stiff = sway(0);
    expect(moving.hips).toBeGreaterThan(stiff.hips + 0.02);
    expect(moving.shoulders).toBeGreaterThan(stiff.shoulders + 0.02);
    expect(moving.head).toBeLessThan(moving.shoulders / 3);
    expect(moving.slip).toBeLessThan(0.02);
  });

  /** how far head and tail tip are off to the left of the line of the hips and chest, halfway into a turn */
  function curveIn(side: 1 | -1) {
    const tiger = createLocomotion(TIGER, segments, level);
    for (let tick = 0; tick < 3 / DT; tick++) tiger.update(DT, AHEAD);
    for (let tick = 0; tick < 0.6 / DT; tick++) tiger.update(DT, { x: side, z: 0 });
    const poses = tiger.pose();
    const at = (id: string) => poses[segments.findIndex((s) => s.id === id)]!;
    const middle = at('chest').start;
    const left = (point: Vector3) =>
      (point.x - middle.x) * Math.cos(tiger.heading) - (point.z - middle.z) * Math.sin(tiger.heading);
    return { head: left(at('skull').end), rump: left(at('pelvis').start), tail: left(at('tail8').end) };
  }

  it.each([1, -1] as const)('curves its spine into a turn to side %i', (side) => {
    // +x is to the left of a tiger heading along z
    const { head, rump, tail } = curveIn(side);
    expect(head * side).toBeGreaterThan(0.15);
    expect(rump * side).toBeGreaterThan(0.03);
    expect(tail * side).toBeGreaterThan(0.15);
  });

  it.each([1, 3, 7])('walks with a long neck of %i segments, its head steady', (neckSegments) => {
    const definition = resize(createTiger(neckSegments), { size: 1, legs: 1, trunk: 1, neck: 3 });
    const list = buildSkeleton(definition);
    expect(list.filter((s) => s.definition.part === 'neck')).toHaveLength(neckSegments);
    const tiger = createLocomotion(definition, list, level);
    const height = [Infinity, -Infinity];
    for (let tick = 0; tick < 6 / DT; tick++) {
      tiger.update(DT, AHEAD);
      const { y } = tiger.pose()[list.findIndex((s) => s.id === 'skull')]!.start;
      if (tick < 3 / DT) continue;
      height[0] = Math.min(height[0]!, y);
      height[1] = Math.max(height[1]!, y);
    }
    expect(height[1]! - height[0]!).toBeLessThan(0.03);
  });

  it('rests its back when it stands', () => {
    const { tiger } = walk(level, 4);
    for (let tick = 0; tick < 8 / DT; tick++) tiger.update(DT, STILL);
    const before = tiger.pose();
    tiger.update(DT, STILL);
    tiger.pose().forEach((pose, i) => expect(pose.end.distanceTo(before[i]!.end)).toBeLessThan(1e-4));
  });
});
