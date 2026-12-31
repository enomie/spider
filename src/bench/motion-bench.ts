/** Scripted runs of every skeleton animal and the humanoid, for checking where their limbs are. Test support. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';
import { createTestFloor } from '../world/test-floor';
import { createObstacleCourse, type Block } from '../world/obstacle-course';
import type { Walker } from '../core/skeleton/walker';
import type { MoveInput } from '../core/move-input';
import { createTestWalker, type TestAnimal } from './test-animals';
import { TICK } from './test-bench';
import type { Segment, SegmentPose } from '../shared/skeleton/segment-types';


export interface Run {
  seconds: number;
  /** walls and the like on the floor */
  blocks?: readonly Block[];
  /** what else is done at a second: ducking, rearing up, a gait style */
  actions?: readonly (readonly [at: number, act: (walker: Walker) => void])[];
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
export async function playRun(name: TestAnimal, run: RunName | Run, sample: (poses: SegmentPose[], segments: readonly Segment[], tick: number, walker: Walker) => void) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  const { seconds, from, input, jump, blocks = [], actions = [] }: Run = typeof run === 'string' ? RUNS[run] : run;
  createObstacleCourse(RAPIER, world, () => 0, blocks);
  world.step();
  const { walker, segments } = createTestWalker(name, {
    rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(from[0], 0, from[1]), heading: 0,
  });
  for (let tick = 0; tick < seconds / TICK; tick++) {
    if (tick === Math.round((jump?.[0] ?? -1) / TICK)) walker.charge();
    if (tick === Math.round((jump?.[1] ?? -1) / TICK)) walker.release();
    for (const [at, act] of actions) if (tick === Math.round(at / TICK)) act(walker);
    walker.update(TICK, input(tick * TICK));
    sample(walker.pose(), segments, tick, walker);
  }
  world.free();
}
