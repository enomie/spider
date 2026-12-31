import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_OBSTACLES } from '../../world/test-obstacles';
import { TIGER } from '../../shared/skeleton/tiger';
import { buildSkeleton } from './skeleton';
import { createBench, type Sample } from '../../bench/test-bench';

let run: Awaited<ReturnType<typeof createBench>>;
beforeAll(async () => {
  run = await createBench(TEST_OBSTACLES);
});

/** deepest the surface of head or neck is inside anything, over a run */
const deepest = (samples: Sample[]) => Math.max(...samples.map((s) => s.head));

describe('tiger body against the world', () => {
  it.each([
    ['wall', { from: [4, 10], toward: [0, 1], walk: 6, rest: 1 }],
    ['wall at a gallop', { from: [4, 10], toward: [0, 1], walk: 3, rest: 1, isSprinting: true }],
    ['trunk', { from: [0, 6], toward: [0, 1], walk: 5, rest: 1 }],
    ['platform', { from: [4, 1.5], toward: [0, 1], walk: 3, rest: 1 }],
    ['log', { from: [0, 1.5], toward: [0, 1], walk: 3, rest: 1 }],
  ] as const)('keeps head and neck out of it: %s', (_, stage) => {
    expect(deepest(run(stage))).toBeLessThan(0.03);
  });

  it('walks over a lying log without rising high or losing hold', () => {
    const samples = run({ from: [0, 1.5], toward: [0, 1], walk: 3, rest: 1 });
    expect(samples.some((s) => s.isAirborne)).toBe(false);
    expect(Math.max(...samples.map((s) => s.center.y))).toBeLessThan(0.9);
    expect(samples.at(-1)!.center.z).toBeGreaterThan(4.3);
    expect(Math.max(...samples.map((s) => s.paws.filter((p) => !p.isSwinging && p.gap > 0.08).length))).toBeLessThan(1);
  });

  it('carries its head level while walking', () => {
    const skull = buildSkeleton(TIGER).findIndex((s) => s.id === 'skull');
    const samples = run({ from: [10, 0], toward: [0, 1], walk: 6, rest: 0 }).slice(180);
    const heights = samples.map((s) => s.poses[skull]!.end.y - s.center.y);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.05);
  });
});

describe('tiger rump', () => {
  const thicknessOf = (name: string) => TIGER.segments.find((s) => s.name === name)!.thickness;

  it('leaves the buttocks to the thighs and carries a slim tail', () => {
    const [rear] = thicknessOf('pelvis');
    expect(rear).toBeLessThan(thicknessOf('thigh')[0]);
    expect(thicknessOf('tail1')[0]).toBeLessThan(rear * 0.7);
  });
});
