import { describe, expect, it } from 'vitest';
import { limbAngles } from '../ik';
import { toBones } from './living-limbs';
import { playRun, RUNS, type RunName } from '../../bench/motion-bench';
import { TEST_ANIMALS } from '../../bench/test-animals';

/** radians a drawn limb may be out of its range: its bones are swung on calmly after solving */
const OUT_OF_RANGE = 0.05;
/**
 * The human on all fours folds its long legs fast in a leap. The calm swing of the bones, which every animal has, turns
 * them from one pose in range to the next in a straight line, and there that cuts a corner of the hip's range. Open:
 * swinging them in joint angles.
 */
const CUTS_A_CORNER: Partial<Record<string, number>> = { 'humanoid:all-fours': 0.08 };
const LIMBS = [['upperArm', 'forearm', 'metacarpus'], ['thigh', 'shank', 'metatarsus']] as const;

describe('drawn limbs stay in their joint ranges', () => {
  it.each(TEST_ANIMALS)('%s', async (name) => {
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
    expect(excess).toBeLessThan(CUTS_A_CORNER[name] ?? OUT_OF_RANGE);
  });
});
