/** Scripted runs of every skeleton animal and the humanoid, for checking where their limbs are. Test support. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { createWalker } from '../../app/animal-walkers';
import type { AnimalName } from '../../app/animals';
import { GRAVITY } from '../../shared/constants';
import { createTestFloor } from '../../world/test-floor';
import type { MoveInput } from '../move-input';
import type { Segment, SegmentPose } from './skeleton';

const TICK = 1 / 60;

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
  walk: { seconds: 6, from: [0, 0], input: (time) => (time < 2 ? ahead : time < 4 ? { x: 1, z: 0 } : { x: -0.7, z: -0.7 }) },
  jump: { seconds: 3, from: [0, 0], input: () => still, jump: [0.2, 0.9] },
} satisfies Record<string, Run>;

export type RunName = keyof typeof RUNS;

/** calls `sample` with the pose of every tick */
export async function playRun(name: AnimalName, run: RunName, sample: (poses: SegmentPose[], segments: readonly Segment[], tick: number) => void) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  const { seconds, from, input, jump }: Run = RUNS[run];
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
