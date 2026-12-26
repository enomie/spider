import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createGaze } from './gaze';

const run = (gaze: ReturnType<typeof createGaze>, toward: Vector3 | null, seconds: number) => {
  for (let time = 0; time < seconds; time += 1 / 120) gaze.update(toward, 1 / 120);
};

describe('gaze', () => {
  it('turns toward a point, after a moment', () => {
    const gaze = createGaze();
    run(gaze, new Vector3(3, 0, 3), 0.05);
    expect(gaze.yaw).toBe(0);
    run(gaze, new Vector3(3, 0, 3), 1);
    expect(gaze.yaw).toBeCloseTo(Math.PI / 4, 3);
  });

  it('ignores a point that hardly moves', () => {
    const gaze = createGaze();
    run(gaze, new Vector3(0.1, 0, 3), 1);
    expect(gaze.yaw).toBe(0);
  });

  it('looks ahead again without a point', () => {
    const gaze = createGaze();
    run(gaze, new Vector3(1, 0, 3), 1);
    run(gaze, null, 1);
    expect(gaze.yaw).toBeCloseTo(0, 3);
  });
});
