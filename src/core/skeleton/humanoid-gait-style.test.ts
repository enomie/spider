import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { GAIT_DIFFERENCES, mixGaitStyle, NEUTRAL_GAIT_STYLE, type GaitStyle } from '../../shared/skeleton/gait-style';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);
const DT = 1 / 60;
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

/** walks ahead; once under way, records hips, shoulders and feet */
function walk(style: GaitStyle) {
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3() });
  humanoid.setGaitStyle(style);
  return Array.from({ length: 6 / DT }, () => {
    humanoid.update(DT, { x: 0, z: 1 });
    const poses = humanoid.pose();
    const start = (id: string) => poses[at(id)]!.start.clone();
    return {
      swinging: humanoid.feet.map((foot) => foot.isSwinging),
      hips: start('thighLeft').sub(start('thighRight')),
      shoulders: start('upperArmLeft').sub(start('upperArmRight')),
      toes: [start('hindToesLeft'), start('hindToesRight')],
      z: humanoid.center.z,
      /** how far the left toes point outward, degrees */
      toeOut: turn(poses[at('hindToesLeft')]!.end.clone().sub(start('hindToesLeft')).setY(0)) * -1 + 90,
      hand: start('metacarpusLeft').z - start('upperArmLeft').z,
      legs: ['Left', 'Right'].map((side) => start(`thigh${side}`).distanceTo(start(`metatarsus${side}`))),
    };
  }).slice(120);
}

const range = (values: number[]) => Math.max(...values) - Math.min(...values);
/** of the line from the right to the left one: turned about the vertical, and tipped about the way ahead, degrees */
const turn = (line: Vector3) => (Math.atan2(line.z, line.x) * 180) / Math.PI;
const roll = (line: Vector3) => (Math.atan2(line.y, line.x) * 180) / Math.PI;

/** every channel twice as strong, so what overstretches shows */
const strong: GaitStyle = {
  ...NEUTRAL_GAIT_STYLE,
  channels: Object.fromEntries(
    Object.entries(NEUTRAL_GAIT_STYLE.channels).map(([name, channel]) => [name, { ...channel, amplitude: 2 * channel.amplitude }]),
  ) as GaitStyle['channels'],
};
const styled = (swagger: number, motivated: number) =>
  mixGaitStyle(NEUTRAL_GAIT_STYLE, [[GAIT_DIFFERENCES.swagger, swagger], [GAIT_DIFFERENCES.motivated, motivated]]);

describe('humanoid gait style', () => {
  it('turns and rolls pelvis and shoulders against each other', () => {
    const run = walk(NEUTRAL_GAIT_STYLE);
    for (const of of [turn, roll]) {
      const hips = run.map((s) => of(s.hips));
      const shoulders = run.map((s) => of(s.shoulders));
      expect(range(hips), of.name).toBeGreaterThan(7);
      expect(range(shoulders), of.name).toBeGreaterThan(4);
      expect(hips.reduce((sum, v, i) => sum + v * shoulders[i]!, 0), of.name).toBeLessThan(0);
    }
  });

  it.each([
    ['neutral', NEUTRAL_GAIT_STYLE], ['doubled', strong],
    ['swagger', styled(1, 0)], ['motivated', styled(0, 1)], ['both at their strongest', styled(1.5, 1.5)],
  ])('%s: planted feet do not slide and no leg overstretches', (_, style) => {
    const run = walk(style);
    const longest = segments[at('thighLeft')]!.definition.length + segments[at('shankLeft')]!.definition.length;
    for (const [i, s] of run.entries()) {
      for (const k of [0, 1]) {
        expect(s.legs[k]).toBeLessThan(longest * 0.9999);
        const last = run[Math.max(0, i - 1)]!;
        if (s.swinging[k] || last.swinging[k]) continue;
        expect(Math.hypot(s.toes[k]!.x - last.toes[k]!.x, s.toes[k]!.z - last.toes[k]!.z)).toBeLessThan(0.02);
      }
    }
  });

  it('is the neutral walk with no style weighted', () => {
    expect(styled(0, 0)).toEqual(NEUTRAL_GAIT_STYLE);
  });

  it('walks wider, toes out and rolling the shoulders with a swagger', () => {
    const [plain, swagger] = [walk(NEUTRAL_GAIT_STYLE), walk(styled(1, 0))];
    const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
    const width = (run: typeof plain) => mean(run.map((s) => s.toes[0]!.x - s.toes[1]!.x));
    const outward = (run: typeof plain) => mean(run.map((s) => s.toeOut));
    expect(width(swagger)).toBeGreaterThan(width(plain) + 0.06);
    expect(outward(swagger)).toBeGreaterThan(outward(plain) + 6);
    expect(range(swagger.map((s) => roll(s.shoulders)))).toBeGreaterThan(range(plain.map((s) => roll(s.shoulders))) + 5);
  });

  it('walks faster, with longer steps and more arm swing when motivated', () => {
    const [plain, motivated] = [walk(NEUTRAL_GAIT_STYLE), walk(styled(0, 1))];
    const covered = (run: typeof plain) => run.at(-1)!.z - run[0]!.z;
    const step = (run: typeof plain) => Math.max(...run.map((s) => Math.abs(s.toes[0]!.z - s.toes[1]!.z)));
    expect(covered(motivated)).toBeGreaterThan(covered(plain) * 1.15);
    expect(step(motivated)).toBeGreaterThan(step(plain) + 0.03);
    expect(range(motivated.map((s) => s.hand))).toBeGreaterThan(range(plain.map((s) => s.hand)) + 0.1);
  });

  it('swings the hands no further than a relaxed walk does', () => {
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3() });
    const ahead = Array.from({ length: 6 / DT }, () => {
      humanoid.update(DT, { x: 0, z: 1 });
      const poses = humanoid.pose();
      return poses[at('metacarpusLeft')]!.start.z - poses[at('upperArmLeft')]!.start.z;
    }).slice(120);
    expect(range(ahead)).toBeGreaterThan(0.25);
    expect(range(ahead)).toBeLessThan(0.43);
  });
});

/** ground strewn with low blocks, the same every run */
function createRoughWorld(highest: number) {
  const rough = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, rough);
  const random = createRandom(5);
  for (let i = 0; i < 500; i++) {
    const block = RAPIER.ColliderDesc.cuboid(0.1 + random() * 0.3, highest * random(), 0.1 + random() * 0.3);
    rough.createCollider(block.setTranslation((random() - 0.5) * 24, 0, (random() - 0.5) * 24));
  }
  rough.step();
  return rough;
}

const createRandom = (seed: number) => {
  let state = seed * 7919;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
};

describe('humanoid walking and stopping on rough ground', () => {
  it('does not sink into a lunge when a foot trails behind', () => {
    const rough = createRoughWorld(0.18);
    let lowest = Infinity;
    for (let seed = 1; seed < 80; seed++) {
      const random = createRandom(seed);
      const position = new Vector3((random() - 0.5) * 16, 0, (random() - 0.5) * 16);
      const humanoid = createUpright({ rapier: RAPIER, world: rough, definition: HUMANOID, segments, position });
      let input = { x: 0, z: 0 };
      let left = 0;
      // uneven frames, walking off, turning and stopping at any time
      for (let time = 0; time < 12; ) {
        const dt = 1 / 120 + random() * random() * 0.09;
        time += dt;
        if (left <= 0) {
          const way = random() * 7;
          input = random() > 0.35 ? { x: Math.sin(way), z: Math.cos(way) } : { x: 0, z: 0 };
          left = 0.15 + random() * 2;
        }
        left -= dt;
        humanoid.update(dt, input);
        const poses = humanoid.pose();
        if (!humanoid.isAirborne) lowest = Math.min(lowest, poses[at('thighLeft')]!.start.y - humanoid.position.y);
      }
    }
    // standing, the hips are about 0.93 over the ground; a long step from one block to another takes them to 0.7
    expect(lowest).toBeGreaterThan(0.69);
    // many walks: slower than the usual limit
  }, 30_000);
});
