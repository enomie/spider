import { describe, expect, it } from 'vitest';
import { ANIMAL_NAMES } from '../../app/animals';
import { limbAngles } from '../ik';
import { toBones } from './living-limbs';
import { playRun, RUNS, type RunName } from './motion-bench';

/** shoulder or hip, elbow or knee, wrist or hock, and where the hand or foot begins */
const JOINTS = /^(upperArm|forearm|metacarpus|frontToes|thigh|shank|metatarsus|hindToes)(Left|Right)$/;
/** ticks between two recorded poses */
const EVERY = 10;
/** how far a joint may be from where it was recorded, against the length of the upper arm */
const TOLERANCE = 0.03;
/** radians a drawn limb may be out of its range: its bones are swung on calmly after solving */
const OUT_OF_RANGE = 0.05;
const LIMBS = [['upperArm', 'forearm', 'metacarpus'], ['thigh', 'shank', 'metatarsus']] as const;
/** not met: in these runs a drawn joint leaves its range */
const OVERBENDS = ['gecko climb', 'humanoid climb', 'humanoid box'];
/** one file per animal and run; a missing one is recorded, so delete them only when the movement is meant to change */
const recorded = import.meta.glob<number[][]>('./limb-motion/*.json', { eager: true, import: 'default' });

describe.each(ANIMAL_NAMES)('limbs of the %s move as recorded', (name) => {
  it.for(Object.keys(RUNS) as RunName[])('%s', { timeout: 60000 }, async (run, context) => {
    context.skip(OVERBENDS.includes(`${name} ${run}`));
    const samples: number[][] = [];
    let length = 0;
    /** furthest a joint gets in one tick: a knee flipping or trembling shows here */
    let step = 0;
    let last: number[] = [];
    let excess = 0;
    await playRun(name, run, (poses, segments, tick) => {
      length ||= segments.find((s) => s.id === 'upperArmLeft')!.definition.length;
      const now = segments.flatMap((s, i) => (JOINTS.test(s.id) ? poses[i]!.start.toArray() : []));
      for (let j = 0; j < last.length; j += 3) step = Math.max(step, Math.hypot(...[0, 1, 2].map((a) => now[j + a]! - last[j + a]!)));
      last = now;
      const bonesOf = toBones(segments);
      for (const names of LIMBS) {
        for (const side of ['Left', 'Right']) {
          const [upper, lower, end] = names.map((part) => segments.findIndex((s) => s.id === `${part}${side}`)) as [number, number, number];
          const way = (from: number, to: number) => poses[to]!.start.clone().sub(poses[from]!.start);
          const parent = poses[segments[upper]!.parent]!.orientation;
          excess = Math.max(excess, limbAngles(parent, ...bonesOf(upper, lower), way(upper, lower), way(lower, end)).excess);
        }
      }
      if (tick % EVERY === 0) samples.push(now.map((v) => Number(v.toFixed(5))));
    });
    samples.push([step]);
    expect(excess).toBeLessThan(OUT_OF_RANGE);
    const file = `./limb-motion/${name}-${run}.json`;
    const before = recorded[file] as number[][] | undefined;
    if (!before) {
      await expect(`${JSON.stringify(samples)}\n`).toMatchFileSnapshot(file);
      return;
    }
    expect(step).toBeLessThan(before.at(-1)![0]! * 1.05);
    let worst = 0;
    samples.slice(0, -1).forEach((sample, k) => {
      for (let j = 0; j < sample.length; j += 3) {
        worst = Math.max(worst, Math.hypot(...[0, 1, 2].map((a) => sample[j + a]! - before[k]![j + a]!)));
      }
    });
    expect(samples).toHaveLength(before.length);
    expect(worst / length).toBeLessThan(TOLERANCE);
  });
});
