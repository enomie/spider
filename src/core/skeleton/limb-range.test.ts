import { describe, expect, it } from 'vitest';
import { ANIMAL_NAMES } from '../../app/animals';
import { limbAngles } from '../ik';
import { toBones } from './living-limbs';
import { playRun, RUNS, type RunName } from './motion-bench';

/** radians a drawn limb may be out of its range: its bones are swung on calmly after solving */
const OUT_OF_RANGE = 0.05;
const LIMBS = [['upperArm', 'forearm', 'metacarpus'], ['thigh', 'shank', 'metatarsus']] as const;

describe('drawn limbs stay in their joint ranges', () => {
  it.each(ANIMAL_NAMES)('%s', async (name) => {
    let excess = 0;
    for (const run of Object.keys(RUNS) as RunName[]) {
      await playRun(name, run, (poses, segments) => {
        const bonesOf = toBones(segments);
        for (const names of LIMBS) {
          for (const side of ['Left', 'Right']) {
            const [upper, lower, end] = names.map((part) => segments.findIndex((s) => s.id === `${part}${side}`)) as [number, number, number];
            const way = (from: number, to: number) => poses[to]!.start.clone().sub(poses[from]!.start);
            const parent = poses[segments[upper]!.parent]!.orientation;
            excess = Math.max(excess, limbAngles(parent, ...bonesOf(upper, lower), way(upper, lower), way(lower, end)).excess);
          }
        }
      });
    }
    expect(excess).toBeLessThan(OUT_OF_RANGE);
  });
});
