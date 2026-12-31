/**
 * Where the arms of every skeleton animal are through all its movements, against its chest: recorded before the arms
 * get one owner (`docs/HANDS_AND_WEAPONS.md`) and compared after each slice of that work. Test support.
 */
import { Vector3 } from 'three';
import type { MoveInput } from '../core/move-input';
import { GAIT_DIFFERENCES, mixGaitStyle, NEUTRAL_GAIT_STYLE } from '../shared/skeleton/gait-style';
import { playRun, type Run } from './motion-bench';
import type { TestAnimal } from './test-animals';

const still: MoveInput = { x: 0, z: 0 };
const ahead: MoveInput = { x: 0, z: 1 };
const sprint: MoveInput = { x: 0, z: 1, isSprinting: true };
const swagger = mixGaitStyle(NEUTRAL_GAIT_STYLE, [[GAIT_DIFFERENCES.swagger, 1]]);
/** a wall ahead, high enough that nothing gets over it, and where its face is */
const WALL: Run['blocks'] = [{ size: [3, 8, 0.5], position: [0, 4, 3] }];
const FACE = 2.75;
/** the small slow gecko starts right at it, or it would not get there */
const AT_WALL: Partial<Record<TestAnimal, Run['from']>> = { gecko: [0, FACE - 0.3] };
/** ticks between two samples */
const EVERY = 5;

type Stance = Pick<Run, 'actions'>;
const ON_FOURS: Stance = { actions: [[0, (walker) => walker.setUpright?.(false)]] };
const UPRIGHT: Stance = { actions: [[0, (walker) => walker.setUpright?.(true)]] };

/** what every stance does: stands, walks ahead, aside and back, sprints, stops and leaps out of a stride and standing */
const moving = (stance: Stance): Run => ({
  ...stance,
  seconds: 17,
  from: [0, 0],
  input: (t) => (t < 3 ? still : t < 5 ? ahead : t < 6.5 ? { x: 1, z: 0 } : t < 8 ? { x: 0, z: -1 } : t < 11 ? sprint : t < 13 ? still : still),
  jump: [9.5, 10],
});
const leaping = (stance: Stance): Run => ({ ...stance, seconds: 6, from: [0, 0], input: () => still, jump: [2.5, 3.2] });
const also = (stance: Stance, ...actions: NonNullable<Run['actions']>): Stance => ({ actions: [...stance.actions!, ...actions] });
const walking = (stance: Stance): Run => ({ ...stance, seconds: 6, from: [0, 0], input: (t) => (t < 2 ? still : ahead) });

export const HAND_RUNS = {
  fours: moving(ON_FOURS),
  foursLeap: leaping(ON_FOURS),
  foursDucked: walking(also(ON_FOURS, [1, (walker) => walker.toggleDuck?.()])),
  foursStyle: walking(also(ON_FOURS, [0, (walker) => walker.setGaitStyle?.(swagger)])),
  upright: moving(UPRIGHT),
  uprightLeap: leaping(UPRIGHT),
  uprightDucked: walking(also(UPRIGHT, [1, (walker) => walker.toggleDuck?.()])),
  uprightStyle: walking(also(UPRIGHT, [0, (walker) => walker.setGaitStyle?.(swagger)])),
  rearingUpAndDown: {
    ...also(ON_FOURS, [2, (walker) => walker.setUpright?.(true)], [6, (walker) => walker.setUpright?.(false)]),
    seconds: 10, from: [0, 0], input: () => still,
  },
  climb: { ...ON_FOURS, seconds: 12, from: [0, 0], blocks: WALL, input: () => ahead },
} satisfies Record<string, Run>;

/** elbow, wrist and finger tips of the left and then the right arm, in the chest's own frame, millimeters */
export type ArmSample = number[];

export interface HandRun {
  samples: ArmSample[];
  /** that the run did what it is named for: the highest its middle got and the furthest it reared up, 0..1 */
  height: number;
  upright: number;
}

export async function recordHands(animal: TestAnimal, run: keyof typeof HAND_RUNS): Promise<HandRun> {
  const result: HandRun = { samples: [], height: 0, upright: 0 };
  const given: Run = HAND_RUNS[run];
  await playRun(animal, run === 'climb' ? { ...given, from: AT_WALL[animal] ?? given.from } : given, (poses, segments, tick, walker) => {
    result.height = Math.max(result.height, Math.round(walker.center.y * 1000) / 1000);
    result.upright = Math.max(result.upright, Math.round((walker.upright ?? 0) * 100) / 100);
    if (tick % EVERY) return;
    const at = (id: string) => poses[segments.findIndex((s) => s.id === id)]!;
    const chest = at('chest');
    const back = chest.orientation.clone().invert();
    result.samples.push(['Left', 'Right'].flatMap((side) =>
      [at(`forearm${side}`).start, at(`metacarpus${side}`).start, at(`frontToes${side}`).end].flatMap((point) =>
        new Vector3().subVectors(point, chest.start).applyQuaternion(back).toArray().map((v) => Math.round(v * 10_000) / 10))));
  });
  return result;
}

/** the furthest any of the recorded points lies from where it was, millimeters, and the sample it does so in */
export function handDeviation(was: HandRun, is: HandRun): { most: number; sample: number } {
  const worst = { most: was.samples.length === is.samples.length ? 0 : Infinity, sample: 0 };
  was.samples.forEach((sample, i) => {
    for (let p = 0; p < sample.length; p += 3) {
      const now = is.samples.at(i);
      if (!now) return;
      const off = Math.hypot(sample[p]! - now[p]!, sample[p + 1]! - now[p + 1]!, sample[p + 2]! - now[p + 2]!);
      if (off > worst.most) Object.assign(worst, { most: off, sample: i });
    }
  });
  return worst;
}
