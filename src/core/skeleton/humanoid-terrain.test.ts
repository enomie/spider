import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse, type Block } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const DT = 1 / 60;
const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);
const SLOPE = (15 * Math.PI) / 180;
const RISE = 0.17;
const DEPTH = 0.35;
const LOG = { x: 50, y: 0.08, z: 3, radius: 0.1 };

/** a lane each, all walked along +z from z = 0: a ramp, stairs, a log and a slope too steep to walk */
const BLOCKS: Block[] = [
  { size: [3, 0.2, 6], position: [30, 3 * Math.sin(SLOPE) - 0.1 * Math.cos(SLOPE), 2 + 3 * Math.cos(SLOPE)], rotation: [-SLOPE, 0, 0] },
  ...[1, 2, 3, 4].map((n): Block => ({ size: [3, n * RISE, DEPTH], position: [40, (n * RISE) / 2, 2 + (n - 0.5) * DEPTH] })),
  { size: [3, 4 * RISE, 4], position: [40, 2 * RISE, 2 + 4 * DEPTH + 2] },
  { size: [LOG.radius, 3], position: [LOG.x, LOG.y, LOG.z], rotation: [0, 0, Math.PI / 2] },
  { size: [3, 0.2, 6], position: [60, 2.4, 4], rotation: [-0.96, 0, 0] },
  // faces as high as its chest, a box and a thin fence
  ...[1.25, 1.4, 1.55].map((height, i): Block => ({ size: [3, height, 2], position: [70 + 10 * i, height / 2, 3] })),
  { size: [3, 1.4, 0.08], position: [110, 0.7, 3] },
];

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, BLOCKS);
  world.step();
});

function walk(x: number, seconds: number, input: (time: number) => { x: number; z: number } = () => ({ x: 0, z: 1 })) {
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(x, 0, 0) });
  return Array.from({ length: seconds / DT }, (_, i) => {
    humanoid.update(DT, input(i * DT));
    const poses = humanoid.pose();
    const of = (id: string) => poses[at(id)]!;
    return {
      at: humanoid.position.clone(),
      heading: humanoid.heading,
      swinging: humanoid.feet.map((foot) => foot.isSwinging),
      toes: ['Left', 'Right'].map((side) => of(`hindToes${side}`).start.clone()),
      heels: ['Left', 'Right'].map((side) => of(`metatarsus${side}`).start.clone()),
      hip: of('thighLeft').start.clone().add(of('thighRight').start).multiplyScalar(0.5),
      chest: of('chest').end.clone().sub(of('pelvis').start),
    };
  });
}
type Sample = ReturnType<typeof walk>[number];

/** how far the planted balls of the feet are from resting on `ground`, the worst of the few worst left out */
function offGround(run: Sample[], ground: (toe: Vector3) => number): number {
  const off = run.flatMap((s) => s.toes.flatMap((toe, k) => (s.swinging[k] ? [] : [Math.abs(toe.y - 0.025 - ground(toe))])));
  return off.sort((a, b) => a - b)[Math.floor(off.length * 0.95)]!;
}
const largestStep = (run: Sample[], of: (s: Sample) => number) => Math.max(...run.slice(1).map((s, i) => Math.abs(of(s) - of(run[i]!))));
/** how far the left foot is to the left of the right one, seen along the heading */
const apart = ({ toes, heading }: Sample) => (toes[0]!.x - toes[1]!.x) * Math.cos(heading) - (toes[0]!.z - toes[1]!.z) * Math.sin(heading);

describe('humanoid on terrain', () => {
  it('walks up a ramp, its feet on it, leaning into the climb', () => {
    const run = walk(30, 7);
    const up = run.filter((s) => s.at.z > 3 && s.at.z < 6.5);
    expect(run.at(-1)!.at.y).toBeGreaterThan(1.2);
    expect(offGround(up, (toe) => (toe.z - 2) * Math.tan(SLOPE))).toBeLessThan(0.05);
    const flat = run.filter((s) => s.at.z > 0.5 && s.at.z < 1.5);
    const lean = (part: Sample[]) => part.reduce((sum, s) => sum + s.chest.z / s.chest.y, 0) / part.length;
    expect(lean(up)).toBeGreaterThan(lean(flat) + 0.04);
  });

  it('climbs stairs without jumps of the hips', () => {
    const run = walk(40, 6);
    expect(run.at(-1)!.at.y).toBeCloseTo(4 * RISE, 1);
    expect(largestStep(run, (s) => s.hip.y)).toBeLessThan(0.025);
    // over its edges the ball of a foot may stand a little off the step below or above
    const step = (z: number) => RISE * Math.max(0, Math.min(4, Math.floor((z - 2) / DEPTH) + 1));
    expect(offGround(run, (toe) => [-0.04, 0, 0.04].map((d) => step(toe.z + d)).reduce((a, b) => (Math.abs(toe.y - 0.025 - b) < Math.abs(toe.y - 0.025 - a) ? b : a)))).toBeLessThan(0.05);
  });

  it('steps over a log without its feet going through', () => {
    const run = walk(LOG.x, 5);
    expect(run.at(-1)!.at.z).toBeGreaterThan(4.5);
    for (const s of run) {
      for (const toe of s.toes) expect(Math.hypot(toe.y - LOG.y, toe.z - LOG.z)).toBeGreaterThan(LOG.radius - 0.01);
    }
  });

  it('stops before a slope too steep to walk', () => {
    expect(walk(60, 6).at(-1)!.at.y).toBeLessThan(0.35);
  });

  it.each([70, 80, 90, 110])('stops before a face as high as its chest, lane %d', (x) => {
    const run = walk(x, 6);
    expect(run.at(-1)!.at.z).toBeLessThan(x === 110 ? 2.8 : 1.8);
    expect(run.at(-1)!.at.y).toBeCloseTo(0, 1);
  });

  it('turns around on the spot without crossing its legs', () => {
    const run = walk(0, 4, () => ({ x: 0, z: -1 }));
    const turned = run.findIndex((s) => Math.abs(s.heading) > 3.1);
    expect(turned).toBeGreaterThan(0);
    expect(run[turned]!.at.length()).toBeLessThan(0.35);
    for (const s of run) expect(apart(s)).toBeGreaterThan(0.02);
  });

  it('walks a curve without sliding or crossing', () => {
    const run = walk(10, 8, (time) => ({ x: Math.sin(time), z: Math.cos(time) })).slice(30);
    for (const [i, s] of run.entries()) {
      expect(apart(s)).toBeGreaterThan(0.02);
      const last = run[Math.max(0, i - 1)]!;
      for (const k of [0, 1]) {
        if (s.swinging[k] || last.swinging[k]) continue;
        expect(Math.hypot(s.toes[k]!.x - last.toes[k]!.x, s.toes[k]!.z - last.toes[k]!.z)).toBeLessThan(0.02);
      }
    }
  });
});
