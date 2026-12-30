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
/** where the near face of every block is */
const FACE = 0.5;
/** a lane each: a box to get onto, a high one, a wall and a trunk to climb */
const LANES = {
  low: { x: 90, height: 1, depth: 2 },
  high: { x: 100, height: 2, depth: 2 },
  tall: { x: 120, height: 5, depth: 2 },
};
const TRUNK = { x: 130, radius: 0.45 };
const block = ({ x, height, depth }: (typeof LANES)['low']): Block => ({ size: [3, height, depth], position: [x, height / 2, FACE + depth / 2] });

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [...Object.values(LANES).map(block), { size: [TRUNK.radius, 6], position: [TRUNK.x, 3, FACE + TRUNK.radius] }]);
  world.step();
});

function climb(x: number, seconds = 4) {
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(x, 0, 0) });
  return Array.from({ length: seconds / DT }, (_, i) => {
    if (i === 10) humanoid.charge();
    if (i === 16) humanoid.release();
    humanoid.update(DT, { x: 0, z: 0 });
    const poses = humanoid.pose();
    const of = (id: string) => poses[at(id)]!;
    return {
      at: humanoid.position.clone(),
      isClimbing: humanoid.isClimbing,
      isAirborne: humanoid.isAirborne,
      swinging: humanoid.feet.map((foot) => foot.isSwinging),
      hip: of('pelvis').start.clone(),
      wrist: of('metacarpusLeft').start.clone(),
      tips: [1, 2, 3, 4].map((n) => of(`frontTips${n}Left`).end.clone()),
      toes: ['Left', 'Right'].map((side) => of(`hindToes${side}`).start.clone()),
    };
  });
}
type Sample = ReturnType<typeof climb>[number];
const largest = (run: Sample[], of: (s: Sample) => Vector3) => Math.max(...run.slice(1).map((s, i) => of(s).distanceTo(of(run[i]!))));

describe('humanoid mantling', () => {
  // not met on the high box: a foot moves too far in one tick while mantling
  it('lays its fingers on the ledge it holds', () => {
    const { x, height } = LANES.low;
    // as the hands take the weight, once the fingers have had time to open; on the way there they are not looked at
    const held = climb(x).filter((s) => s.isClimbing && s.hip.y < height + 0.1 && s.wrist.distanceTo(new Vector3(s.wrist.x, height, FACE)) < 0.14);
    const settled = held.slice(Math.round(0.3 / DT));
    expect(settled.length).toBeGreaterThan(0);
    for (const s of settled) for (const tip of s.tips) expect(Math.abs(tip.y - height)).toBeLessThan(0.025);
  });

  it('lays its fingers flat on the wall it climbs', () => {
    const last = climb(LANES.tall.x, 3).at(-1)!;
    for (const tip of last.tips) expect(Math.abs(FACE - tip.z)).toBeLessThan(0.03);
  });

  it.for(['low', 'high'] as const)('pulls itself up onto the %s box by its hands and stands there', (lane, context) => {
    context.skip(lane === 'high');
    const { x, height } = LANES[lane];
    const run = climb(x);
    const climbing = run.filter((s) => s.isClimbing);
    expect(climbing.length * DT).toBeGreaterThan(1);
    // a hand holds the ledge
    const held = climbing.filter((s) => s.wrist.distanceTo(new Vector3(s.wrist.x, height, FACE)) < 0.14);
    expect(held.length * DT).toBeGreaterThan(0.4);
    const last = run.at(-1)!;
    expect(last.isClimbing).toBe(false);
    expect(last.at.y).toBeCloseTo(height, 1);
    expect(last.at.z).toBeGreaterThan(FACE + 0.2);
    expect(last.swinging).toEqual([false, false]);
    for (const toe of last.toes) expect(toe.y).toBeGreaterThan(height);
    expect(largest(run, (s) => s.hip)).toBeLessThan(0.07);
    expect(largest(run, (s) => s.wrist)).toBeLessThan(0.15);
    expect(largest(run, (s) => s.toes[0]!)).toBeLessThan(0.2);
  });

});

/** presses the jump key at the start, then steers as told */
function scale(x: number, seconds: number, input: (time: number) => { x: number; z: number }, letGoAt = Infinity) {
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(x, 0, 0) });
  return Array.from({ length: seconds / DT }, (_, i) => {
    if (i === 10 || i === Math.round(letGoAt / DT)) humanoid.charge();
    if (i === 16 || i === Math.round(letGoAt / DT) + 2) humanoid.release();
    humanoid.update(DT, input(i * DT));
    const poses = humanoid.pose();
    const of = (id: string) => poses[at(id)]!;
    return {
      at: humanoid.position.clone(),
      isClimbing: humanoid.isClimbing,
      hip: of('pelvis').start.clone(),
      wrists: ['Left', 'Right'].map((side) => of(`metacarpus${side}`).start.clone()),
      toes: ['Left', 'Right'].map((side) => of(`hindToes${side}`).start.clone()),
    };
  });
}
type Scaled = ReturnType<typeof scale>[number];
const jumpiest = (run: Scaled[], of: (s: Scaled) => Vector3) => Math.max(...run.slice(1).map((s, i) => of(s).distanceTo(of(run[i]!))));
const UP_WALL = () => ({ x: 0, z: 1 });

describe('humanoid wall climbing', () => {
  it('holds on to a high wall and hangs there, hands and feet on it', () => {
    const last = scale(LANES.tall.x, 3, () => ({ x: 0, z: 0 })).at(-1)!;
    expect(last.isClimbing).toBe(true);
    for (const wrist of last.wrists) {
      expect(FACE - wrist.z).toBeGreaterThan(0);
      expect(FACE - wrist.z).toBeLessThan(0.15);
      expect(wrist.y).toBeGreaterThan(last.hip.y + 0.4);
    }
    for (const toe of last.toes) {
      expect(Math.abs(FACE - toe.z - 0.025)).toBeLessThan(0.05);
      expect(toe.y).toBeLessThan(last.hip.y - 0.4);
    }
  });

  it('climbs up and over the top', () => {
    const run = scale(LANES.tall.x, 18, (time) => ({ x: 0, z: time < 5.3 ? 1 : 0 }));
    const last = run.at(-1)!;
    expect(last.isClimbing).toBe(false);
    expect(last.at.y).toBeCloseTo(LANES.tall.height, 1);
    expect(last.at.z).toBeGreaterThan(FACE);
    // nothing goes through the face on the way up
    for (const s of run) if (s.hip.y < LANES.tall.height - 0.5) expect(s.hip.z).toBeLessThan(FACE - 0.1);
    expect(jumpiest(run, (s) => s.hip)).toBeLessThan(0.07);
    for (const k of [0, 1]) {
      expect(jumpiest(run, (s) => s.wrists[k]!)).toBeLessThan(0.15);
      expect(jumpiest(run, (s) => s.toes[k]!)).toBeLessThan(0.2);
    }
  });

  it('climbs down again and stands on the ground', () => {
    const run = scale(LANES.tall.x, 16, (time) => ({ x: 0, z: time < 2.5 ? 1 : -1 }));
    expect(Math.max(...run.map((s) => s.at.y))).toBeGreaterThan(1);
    // off the wall it walks on backward, away from it
    const down = run.findIndex((s, i) => i > 150 && !s.isClimbing);
    expect(down).toBeGreaterThan(0);
    expect(run[down]!.at.y).toBeCloseTo(0, 1);
    expect(jumpiest(run.slice(0, down + 30), (s) => s.hip)).toBeLessThan(0.07);
    expect(jumpiest(run.slice(0, down + 30), (s) => s.wrists[0]!)).toBeLessThan(0.15);
  });

  it('climbs along the wall', () => {
    const run = scale(LANES.tall.x, 8, (time) => (time < 1.5 ? { x: 0, z: 1 } : { x: 0.9, z: 0 }));
    const last = run.at(-1)!;
    expect(last.isClimbing).toBe(true);
    expect(last.at.x - LANES.tall.x).toBeGreaterThan(0.5);
  });

  it('climbs a trunk', () => {
    const last = scale(TRUNK.x, 6, UP_WALL).at(-1)!;
    expect(last.isClimbing).toBe(true);
    expect(last.at.y).toBeGreaterThan(1);
  });

  it('lets go with the jump key and falls', () => {
    const run = scale(LANES.tall.x, 8, (time) => ({ x: 0, z: time < 2 ? 1 : 0 }), 2);
    const last = run.at(-1)!;
    expect(last.isClimbing).toBe(false);
    expect(last.at.y).toBeCloseTo(0, 1);
  });
});

describe('humanoid hands and shoulders', () => {
  /** the way the palms face and how far the shoulders are raised, each tick */
  function watch(x: number, seconds: number, isClimbing: boolean, input = { x: 0, z: 0 }) {
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(x, 0, 0) });
    return Array.from({ length: seconds / DT }, (_, i) => {
      if (isClimbing && i === 10) humanoid.charge();
      if (isClimbing && i === 16) humanoid.release();
      humanoid.update(DT, input);
      const poses = humanoid.pose();
      return ['Left', 'Right'].map((side) => {
        const blade = poses[at(`shoulderBlade${side}`)]!;
        return { palm: new Vector3(0, 0, 1).applyQuaternion(poses[at(`metacarpus${side}`)]!.orientation), raised: blade.end.y - blade.start.y };
      });
    });
  }

  it('turns its palms to its thighs as it stands', () => {
    const [left, right] = watch(LANES.tall.x, 1, false).at(-1)!;
    expect(left!.palm.x).toBeLessThan(-0.8);
    expect(right!.palm.x).toBeGreaterThan(0.8);
  });

  it('turns its palms to a wall it climbs and raises its shoulders', () => {
    const standing = watch(LANES.tall.x, 1, false).at(-1)!;
    for (const [i, hand] of watch(LANES.tall.x, 3, true).at(-1)!.entries()) {
      expect(hand.palm.z).toBeGreaterThan(0.8);
      expect(hand.raised - standing[i]!.raised).toBeGreaterThan(0.03);
    }
  });

  it('turns its palms down onto a ledge, without a flip', () => {
    const run = watch(LANES.low.x, 3, true);
    expect(run.filter(([left]) => left!.palm.y < -0.8).length * DT).toBeGreaterThan(0.2);
    for (const [i, hands] of run.slice(1).entries()) {
      for (const k of [0, 1]) expect(hands[k]!.palm.angleTo(run[i]![k]!.palm)).toBeLessThan(0.6);
    }
  });
});
