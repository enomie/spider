import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { createGecko } from './gecko-walker';

const DT = 1 / 60;
const angleOf = ({ start, end }: { start: Vector3; end: Vector3 }) => Math.atan2(end.x - start.x, end.z - start.z);
/** lanes of the test scene */
const WALL = 20;
let world: RAPIER.World;

beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [{ size: [1, 1, 0.2], position: [WALL, 0.5, 0.6] }]);
  world.step();
});

/** walks ahead from x for `seconds`, one sample per tick */
function walk(x: number, seconds: number) {
  const gecko = createGecko(RAPIER, world, new Vector3(x, 0, 0));
  const id = (name: string) => gecko.segments.findIndex((s) => s.id === name);
  return Array.from({ length: seconds / DT }, () => {
    gecko.update(DT, { x: 0, z: 1 });
    const poses = gecko.pose();
    return {
      center: gecko.center.clone(),
      up: gecko.up.clone(),
      isAirborne: gecko.isAirborne,
      swinging: gecko.paws.map((p) => p.isSwinging),
      paws: ['frontToesLeft', 'frontToesRight', 'hindToesLeft', 'hindToesRight'].map((n) => poses[id(n)]!.start.clone()),
      shoulder: poses[id('upperArmLeft')]!.start.clone(),
      elbows: ['forearmLeft', 'shankLeft'].map((n) => poses[id(n)]!.start.x - poses[id('pelvis')]!.start.x),
      /** how far the chest is turned against the hips, seen from above */
      bend: angleOf(poses[id('chest')]!) - angleOf(poses[id('pelvis')]!),
    };
  });
}

describe('gecko walking', () => {
  it('walks flat over the floor on diagonal pairs, legs out to the sides', () => {
    const run = walk(0, 3).slice(60);
    expect(run.at(-1)!.center.z - run[0]!.center.z).toBeGreaterThan(0.15);
    for (const s of run) {
      expect(s.center.y).toBeLessThan(0.06);
      // standing paws are on the floor
      s.paws.forEach((paw, i) => !s.swinging[i] && expect(Math.abs(paw.y)).toBeLessThan(0.012));
      expect(s.paws[0]!.x).toBeGreaterThan(s.shoulder.x + 0.008);
    }
    // front left swings with hind right, not with front right
    const share = (a: number, b: number) => run.filter((s) => s.swinging[a] && s.swinging[b]).length;
    expect(share(0, 3)).toBeGreaterThan(share(0, 1) * 3);
  });

  it('holds elbows and knees out to the side, and every toe on its foot', () => {
    for (const s of walk(0, 3).slice(60)) for (const out of s.elbows) expect(out).toBeGreaterThan(0.028);
    const gecko = createGecko(RAPIER, world, new Vector3(5, 0, 0));
    for (let i = 0; i < 90; i++) gecko.update(DT, { x: 0, z: 1 });
    const poses = gecko.pose();
    gecko.segments.forEach(({ definition, parent }, i) => {
      if (definition.part !== 'leg' || !/(Toes|Inner|Outer|Outmost|humb)$/.test(definition.name)) return;
      expect(poses[i]!.start.distanceTo(poses[parent]!.end), gecko.segments[i]!.id).toBeLessThan(0.006);
    });
  });

  it('describes its segments as large as it poses them', () => {
    const gecko = createGecko(RAPIER, world, new Vector3(5, 0, 0));
    const poses = gecko.pose();
    const chest = gecko.segments.findIndex((s) => s.id === 'chest');
    const { length, thickness } = gecko.segments[chest]!.definition;
    expect(poses[chest]!.start.distanceTo(poses[chest]!.end)).toBeCloseTo(length, 3);
    expect(thickness[0]).toBeLessThan(0.05);
  });

  it('winds from side to side', () => {
    const bends = walk(0, 3).slice(60).map((s) => s.bend);
    expect(Math.max(...bends) - Math.min(...bends)).toBeGreaterThan(0.3);
  });

  it('runs up a wall without letting go', () => {
    const run = walk(WALL, 6);
    expect(run.some((s) => s.isAirborne)).toBe(false);
    expect(run.some((s) => s.up.z < -0.9 && s.center.y > 0.3)).toBe(true);
  });
});

describe('gecko placed anew', () => {
  it('tells where it is and which way it faces', () => {
    const gecko = createGecko(RAPIER, world, new Vector3(5, 0, 0), undefined, 1);
    expect(gecko.heading).toBeCloseTo(1, 1);
    expect(gecko.position.distanceTo(gecko.center)).toBeLessThan(0.1);
  });
});
