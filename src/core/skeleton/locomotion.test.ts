import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse, LANES, BLOCKS, type Block } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { TIGER } from '../../shared/skeleton/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';

const DT = 1 / 60;
const segments = buildSkeleton(TIGER);
/** a thick upright trunk in a lane of its own */
const TRUNK = 40;
const BLOCKS_AND_TRUNK: readonly Block[] = [...BLOCKS, { size: [0.45, 8], position: [TRUNK, 4, 5] }];
/** fastest a part may move on top of the body, meters per tick: more is a leap from place to place */
const MOST = 0.3;

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, BLOCKS_AND_TRUNK);
  world.step();
});

const runs = new Map<string, ReturnType<typeof play>>();
/** each run is simulated once, however many questions are asked of it */
function run(lane: number, seconds: number, isSprinting = false): ReturnType<typeof play> {
  const key = `${lane} ${seconds} ${isSprinting}`;
  if (!runs.has(key)) runs.set(key, play(lane, seconds, isSprinting));
  return runs.get(key)!;
}

/** holds "forward" down a lane and records what the body did */
function play(lane: number, seconds: number, isSprinting = false) {
  const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments, position: new Vector3(lane, 0, 0) });
  const trail: { position: Vector3; up: Vector3 }[] = [];
  let before = tiger.pose();
  const last = new Vector3().copy(tiger.center);
  let leap = 0;
  let worst = '';
  const misses: number[] = [];
  for (let tick = 0; tick < seconds / DT; tick++) {
    tiger.update(DT, { x: 0, z: 1, isSprinting });
    const poses = tiger.pose();
    const travel = last.distanceTo(tiger.center);
    last.copy(tiger.center);
    poses.forEach((pose, i) => {
      const moved = pose.end.distanceTo(before[i]!.end) - travel;
      if (moved > leap) {
        leap = moved;
        worst = `${segments[i]!.id} at ${(tick * DT).toFixed(2)}s, ${tiger.center.toArray().map((v) => v.toFixed(1)).join(',')}`;
      }
    });
    before = poses;
    for (const paw of tiger.paws) {
      if (!paw.isSwinging) misses.push(poses[paw.chain.toes]!.start.distanceTo(paw.point));
    }
    trail.push({ position: tiger.center.clone(), up: tiger.up.clone() });
  }
  misses.sort((a, b) => a - b);
  const some = (test: (p: Vector3, up: Vector3) => boolean) => trail.some((s) => test(s.position, s.up));
  return { tiger, leap, worst, miss: misses[Math.floor(misses.length * 0.95)] ?? 0, some };
}

describe('tiger on any surface', () => {
  it('walks up a wall, under the ceiling and onto its top', () => {
    const { some } = run(LANES.ceiling, 30);
    expect(some((p, up) => up.z < -0.8 && p.y > 1.5)).toBe(true);
    expect(some((p, up) => up.y < -0.8 && p.y > 3)).toBe(true);
    expect(some((p, up) => up.y > 0.9 && p.y > 4.6)).toBe(true);
  });

  it('goes up a trunk', () => {
    expect(run(TRUNK, 14).some((p) => p.y > 4)).toBe(true);
  });

  it.each([
    ['wall and ceiling', LANES.ceiling, 30],
    ['trunk', TRUNK, 14],
    ['stairs', LANES.stairs, 14],
    ['logs and rocks', LANES.logs, 20],
  ] as const)('moves without leaping from place to place: %s', (_name, lane, seconds) => {
    const { leap, worst, miss } = run(lane, seconds);
    expect(leap, worst).toBeLessThan(MOST);
    // on edges and rubble a long leg does not always reach its foothold: known and to be improved
    expect(miss).toBeLessThan(0.2);
  });

  it('gallops with its paws where the core puts them', () => {
    const { tiger, leap, worst, miss } = run(-40, 6, true);
    expect(tiger.gait).toBeCloseTo(2, 1);
    expect(leap, worst).toBeLessThan(MOST);
    expect(miss).toBeLessThan(0.1);
  });
});

describe('tiger back on the surface', () => {
  const along = new Vector3(0, 1, 0);
  const index = (id: string) => segments.findIndex((s) => s.id === id);
  /** degrees the chest points away from the surface against the pelvis */
  function range(lane: number, seconds: number) {
    const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments, position: new Vector3(lane, 0, 0) });
    let [least, most] = [Infinity, -Infinity];
    for (let tick = 0; tick < seconds / DT; tick++) {
      tiger.update(DT, { x: 0, z: 1 });
      const poses = tiger.pose();
      const [hips, chest] = [index('pelvis'), index('chest')].map((i) => along.clone().applyQuaternion(poses[i]!.orientation));
      const angle = (Math.asin(chest!.dot(tiger.up)) - Math.asin(hips!.dot(tiger.up))) * (180 / Math.PI);
      [least, most] = [Math.min(least, angle), Math.max(most, angle)];
    }
    return { least, most };
  }

  it('stays nearly straight on level ground', () => {
    const { least, most } = range(-40, 5);
    expect(most - least).toBeLessThan(15);
  });

  it('raises its shoulders where a wall starts while the hips stay down', () => {
    expect(range(LANES.ceiling, 12).most).toBeGreaterThan(25);
  });
});

describe('tiger gripping like a cat', () => {
  /** goes up the trunk and records the planted front paws while it climbs */
  function climb(lane: number, seconds: number) {
    const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments, position: new Vector3(lane, 0, 0) });
    const paws: { side: number; out: number; isGripping: boolean }[] = [];
    let highest = 0;
    let floorGrip = false;
    for (let tick = 0; tick < seconds / DT; tick++) {
      tiger.update(DT, { x: 0, z: 1 });
      highest = Math.max(highest, tiger.center.y);
      for (const paw of tiger.paws.filter((p) => p.isFront)) {
        if (tiger.up.y > 0.95 && paw.isGripping) floorGrip = true;
        if (paw.isSwinging || Math.abs(tiger.up.y) > 0.3 || tiger.center.y < 1.5) continue;
        const side = paw.name === 'frontLeft' ? 1 : -1;
        // the tiger faces up the trunk and away from the start: its left is +x there as on the ground
        paws.push({ side, out: paw.normal.x * side, isGripping: paw.isGripping });
      }
    }
    return { paws, highest, floorGrip };
  }

  it('reaches around both sides of a trunk with its front paws', () => {
    const { paws, highest } = climb(TRUNK, 14);
    expect(highest).toBeGreaterThan(3);
    for (const side of [1, -1]) {
      const own = paws.filter((p) => p.side === side);
      expect(own.length).toBeGreaterThan(0);
      // the surface under the paw faces away to the paw's own side
      const out = own.reduce((sum, p) => sum + p.out, 0) / own.length;
      expect(out, `side ${side}`).toBeGreaterThan(0.2);
      expect(own.every((p) => p.isGripping)).toBe(true);
    }
  });

  it('keeps its claws in on level ground', () => {
    expect(climb(-40, 4).floorGrip).toBe(false);
  });
});
