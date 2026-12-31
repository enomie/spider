import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_OBSTACLES } from '../../world/test-obstacles';
import { TIGER } from '../../shared/skeleton/tiger';
import { createBench, type Sample, type Stage } from '../../bench/test-bench';
import { buildSkeleton } from './skeleton';

const segments = buildSkeleton(TIGER);
const indexOf = (id: string) => segments.findIndex((s) => s.id === id);

/** where `child` starts, seen from `parent` */
const seenFrom = ({ poses }: Sample, parent: string, child: string): Vector3 => {
  const base = poses[indexOf(parent)]!;
  return poses[indexOf(child)]!.start.clone().sub(base.start).applyQuaternion(base.orientation.clone().invert());
};

const STAGES: Record<string, Stage> = {
  gallop: { from: [10, 0], toward: [0, 1], walk: 3, rest: 1, isSprinting: true },
  trunk: { from: [0, 6], toward: [0, 1], walk: 5, rest: 1 },
};

let run: Awaited<ReturnType<typeof createBench>>;
beforeAll(async () => {
  run = await createBench(TEST_OBSTACLES);
});

describe('tiger hips', () => {
  it.each(Object.entries(STAGES))('stay on the back: %s', (_, stage) => {
    const samples = run(stage);
    for (const side of ['Left', 'Right']) {
      const rest = seenFrom(samples[0]!, 'pelvis', `thigh${side}`);
      const most = Math.max(...samples.map((s) => seenFrom(s, 'pelvis', `thigh${side}`).distanceTo(rest)));
      expect(most).toBeLessThan(0.01);
    }
  });
});
