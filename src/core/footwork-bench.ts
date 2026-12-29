/** Scripted runs of every creature, skeleton animal and the humanoid, telling what each foot does. Test support. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { createWalker } from '../app/animal-walkers';
import { ANIMAL_NAMES, type AnimalName } from '../app/animals';
import { GRAVITY } from '../shared/constants';
import { PRESETS } from '../shared/presets';
import { createObstacleCourse, type Block } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature } from './creature';
import type { MoveInput } from './move-input';

const DT = 1 / 60;
/** the face of the wall they climb */
const FACE = 2.75;
/** low stones in the lane of the rough run, in leg lengths of the body */
const stones = (x: number, length: number): Block[] => Array.from({ length: 24 }, (_, i) => ({
  size: [length * 4, length * (0.06 + 0.05 * ((i * 7) % 3)), length * 0.3],
  position: [x, 0, length * (0.8 + i * 0.7)],
}));

interface Run {
  seconds: number;
  input: (time: number) => MoveInput;
}

export const FOOT_RUNS = {
  walk: { seconds: 5, input: () => ({ x: 0, z: 1 }) },
  sprint: { seconds: 5, input: () => ({ x: 0, z: 1, isSprinting: true }) },
  turn: { seconds: 6, input: (time) => (time % 2 < 1 ? { x: 1, z: 0 } : { x: -1, z: -0.2 }) },
  strafe: { seconds: 5, input: (time) => (time < 1 ? { x: 0, z: 1 } : { x: 1, z: 0 }) },
  climb: { seconds: 7, input: () => ({ x: 0, z: 1 }) },
  rough: { seconds: 6, input: () => ({ x: 0, z: 1 }) },
} satisfies Record<string, Run>;

export type FootRunName = keyof typeof FOOT_RUNS;

export interface FootSample {
  /** where the drawn foot tip is */
  tip: Vector3;
  /** the other end of a sole, which the foot may stand on instead */
  heel?: Vector3;
  /** where its leg hangs */
  mount: Vector3;
  isSwinging: boolean;
}

export interface Tick {
  /** pair by pair from the head back, left before right */
  feet: FootSample[];
  isAirborne: boolean;
}

export const BODY_IDS: readonly string[] = [...PRESETS.map(({ id }) => id), ...ANIMAL_NAMES];

/** length of its longest leg and every tick of one run; the first half second, in which it sets off, is left out */
export async function playFootRun(id: string, run: FootRunName): Promise<{ length: number; ticks: Tick[] }> {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  const definition = PRESETS.find((d) => d.id === id);
  let length = definition ? Math.max(...definition.legs.map((leg) => leg.segments.reduce((sum, s) => sum + s.length, 0))) : 0;
  const x = run === 'climb' ? 20 : run === 'rough' ? 60 : 0;
  // the small and the upright one have their own way up a wall
  const z = run === 'climb' ? FACE - Math.max(0.3, 1.2 * length) : 0;
  const ANIMAL_LEGS: Partial<Record<string, number>> = { tiger: 0.7, chimpanzee: 0.6, gecko: 0.07, humanoid: 0.9 };
  length ||= ANIMAL_LEGS[id]!;
  createObstacleCourse(RAPIER, world, () => 0, [
    { size: [6, 8, 0.5], position: [20, 4, FACE + 0.25] },
    ...stones(60, length),
  ]);
  world.step();
  const ticks: Tick[] = [];
  const { seconds, input }: Run = FOOT_RUNS[run];
  const position = new Vector3(x, 0, z);
  let sample: () => Tick;
  let update: (time: number) => void;
  if (definition) {
    const creature = createCreature({ rapier: RAPIER, world, definition, position });
    update = (time) => creature.update(DT, input(time));
    sample = () => ({
      isAirborne: creature.mode !== 'attached',
      feet: creature.pose.legs.map((leg) => ({
        tip: leg.points[leg.segmentCount]!.clone(), mount: leg.points[0]!.clone(), isSwinging: leg.isSwinging,
      })),
    });
  } else {
    const { walker, segments } = createWalker(id as AnimalName, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position, heading: 0,
    });
    const at = (name: string) => segments.findIndex((s) => s.id === name);
    const legs = (id === 'humanoid' ? [['thigh', 'hindToes']] : [['upperArm', 'frontToes'], ['thigh', 'hindToes']])
      .flatMap(([mount, toes]) => ['Left', 'Right'].map((side) => [at(`${mount}${side}`), at(`${toes}${side}`)] as const));
    const swinging = (): boolean[] => (walker.paws ?? (walker as unknown as { feet: { isSwinging: boolean }[] }).feet).map((foot) => foot.isSwinging);
    update = (time) => walker.update(DT, input(time));
    sample = () => {
      const poses = walker.pose();
      const now = swinging();
      return {
        isAirborne: walker.isAirborne,
        feet: legs.map(([mount, toes], i) => ({
          tip: poses[toes]!.start.clone(), mount: poses[mount]!.start.clone(), isSwinging: now[i]!,
          // an upright one lands on its heel and rolls over onto the ball
          heel: id === 'humanoid' ? poses[at(i ? 'metatarsusRight' : 'metatarsusLeft')]!.start.clone() : undefined,
        })),
      };
    };
  }
  for (let i = 0; i < seconds / DT; i++) {
    update(i * DT);
    const tick = sample();
    if (i * DT >= 0.5) ticks.push(tick);
  }
  world.free();
  return { length, ticks };
}

const flat = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);

/** what M20 asks of the feet, measured over a run */
export function judgeFeet(length: number, ticks: readonly Tick[]) {
  const count = ticks[0]!.feet.length;
  const touched: ([Vector3, Vector3] | null)[] = Array.from({ length: count }, () => null);
  const slips: number[] = [];
  let worst = 0;
  let together = 0;
  let crossed = 0;
  let held = 0;
  let steps = 0;
  ticks.forEach(({ feet, isAirborne }, t) => {
    if (isAirborne) {
      touched.fill(null);
      return;
    }
    held++;
    feet.forEach(({ tip, heel = tip, isSwinging }, i) => {
      if (isSwinging) {
        if (t > 0 && !ticks[t - 1]!.feet[i]!.isSwinging) steps++;
        touched[i] = null;
        return;
      }
      // the drawn pose is blended between two simulated ticks: the first planted one still arrives
      if (t === 0 || ticks[t - 1]!.feet[i]!.isSwinging) return;
      const spot = (touched[i] ??= [tip.clone(), heel.clone()]);
      // a sole rolling from heel to toe lifts its ends, so only how far it gets over the floor counts for one
      const drift = heel === tip ? tip.distanceTo(spot[0]) : Math.min(flat(tip, spot[0]), flat(heel, spot[1]));
      const slip = drift / length;
      slips.push(slip);
      worst = Math.max(worst, slip);
    });
    const pairs: [number, number][] = [];
    for (let i = 0; i < count; i++) {
      if (i % 2 === 0) pairs.push([i, i + 1]);
      if (i + 2 < count) pairs.push([i, i + 2]);
    }
    if (pairs.some(([a, b]) => feet[a]!.isSwinging && feet[b]!.isSwinging)) together++;
    if (pairs.some(([a, b]) => {
      if (b - a !== 2) return false;
      const along = feet[a]!.mount.clone().sub(feet[b]!.mount).normalize();
      return feet[a]!.tip.clone().sub(feet[b]!.tip).dot(along) < 0;
    })) crossed++;
  });
  slips.sort((a, b) => a - b);
  return {
    /** drift of a planted foot from where it touched down, in leg lengths: 95th percentile and worst */
    slip: slips[Math.floor(slips.length * 0.95)] ?? 0,
    worst,
    /** share of the ticks on the ground with two neighboring legs in the air, or two legs of a side crossed */
    together: together / Math.max(1, held),
    crossed: crossed / Math.max(1, held),
    /** steps per leg and second */
    pace: steps / count / (ticks.length * DT),
    /** share of the ticks on a surface */
    held: held / ticks.length,
  };
}
