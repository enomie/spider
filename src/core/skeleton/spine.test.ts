import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_OBSTACLES } from '../../world/test-obstacles';
import { createBench } from '../../bench/test-bench';

let run: Awaited<ReturnType<typeof createBench>>;
beforeAll(async () => {
  run = await createBench(TEST_OBSTACLES);
});

describe('tiger trunk in two halves', () => {
  it('lies straight on level ground', () => {
    for (const { spine: [front, rear] } of run({ from: [10, 0], toward: [0, 1], walk: 3, rest: 2 })) {
      expect(Math.abs(front - rear)).toBeLessThan(0.05);
    }
  });

  it('lies slanted when the front paws stand higher than the hind paws', async () => {
    // a broad flat step: the normals are the same under all paws, only the heights differ
    const onStep = await createBench([{ size: [3, 0.25, 4], position: [0, 0.125, 3] }]);
    const pitched = (walk: number) => {
      const { spine: [front, rear] } = onStep({ from: [0, 0], toward: [0, 1], walk, rest: 2 }).at(-1)!;
      return (front + rear) / 2;
    };
    // standing with the front paws up and the hind paws below, for one of these walks
    expect(Math.min(...[0.3, 0.45, 0.6, 0.75, 0.9].map(pitched))).toBeLessThan(-0.12);
  });
});
