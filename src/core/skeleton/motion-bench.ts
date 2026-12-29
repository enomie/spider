/** Scripted runs of every skeleton animal and the humanoid, for checking where their limbs are. Test support. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { createWalker } from '../../app/animal-walkers';
import type { AnimalName } from '../../app/animals';
import { GRAVITY } from '../../shared/constants';
import { createObstacleCourse } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import type { MoveInput } from '../move-input';
import type { Segment, SegmentPose } from './skeleton';

const TICK = 1 / 60;
/** the face of the wall they climb, and the low box they get onto */
const FACE = 2.75;

interface Run {
  seconds: number;
  from: readonly [x: number, z: number];
  input: (time: number) => MoveInput;
  /** seconds at which it starts gathering itself and lets go */
  jump?: readonly [charge: number, release: number];
}

const ahead: MoveInput = { x: 0, z: 1 };
const still: MoveInput = { x: 0, z: 0 };

export const RUNS = {
  stand: { seconds: 8, from: [0, 0], input: () => still },
  walk: { seconds: 6, from: [0, 0], input: (time) => (time < 2 ? ahead : time < 4 ? { x: 1, z: 0 } : { x: -0.7, z: -0.7 }) },
  run: { seconds: 4, from: [0, 0], input: (time) => ({ ...(time < 3 ? ahead : still), isSprinting: true }) },
  climb: { seconds: 9, from: [20, 0], input: () => ahead },
  jump: { seconds: 3, from: [0, 0], input: () => still, jump: [0.2, 0.9] },
  box: { seconds: 5, from: [40, 0], input: () => still, jump: [0.2, 0.4] },
} satisfies Record<string, Run>;

export type RunName = keyof typeof RUNS;

/** calls `sample` with the pose of every tick */
export async function playRun(name: AnimalName, run: RunName, sample: (poses: SegmentPose[], segments: readonly Segment[], tick: number) => void) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [
    { size: [3, 8, 0.5], position: [20, 4, FACE + 0.25] },
    { size: [3, 1, 2], position: [40, 0.5, 1.5] },
  ]);
  world.step();
  const own: Run = RUNS[run];
  // the small one starts close to the wall; the upright one gets onto a wall by a jump, then climbs on
  const near = run !== 'climb' ? {} : name === 'gecko' ? { from: [20, FACE - 0.3] as const }
    : name === 'humanoid' ? { from: [20, FACE - 0.5] as const, jump: [0.2, 0.3] as const } : {};
  const { seconds, from, input, jump }: Run = { ...own, ...near };
  const { walker, segments } = createWalker(name, {
    rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(from[0], 0, from[1]), heading: 0,
  });
  for (let tick = 0; tick < seconds / TICK; tick++) {
    if (tick === Math.round((jump?.[0] ?? -1) / TICK)) walker.charge();
    if (tick === Math.round((jump?.[1] ?? -1) / TICK)) walker.release();
    walker.update(TICK, input(tick * TICK));
    sample(walker.pose(), segments, tick);
  }
  world.free();
}
