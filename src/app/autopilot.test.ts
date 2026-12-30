import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createAutopilot } from './autopilot';

const run = (pilot: ReturnType<typeof createAutopilot>, seconds: number, at: (time: number) => Vector3, isUp = true): boolean => {
  for (let time = 0; time < seconds; time += 0.1) if (pilot.update(0.1, at(time), 1, isUp).isDone) return true;
  return false;
};

describe('autopilot', () => {
  it('goes ahead and ends the run behind the finish', () => {
    const pilot = createAutopilot(5);
    expect(pilot.update(0.1, new Vector3(), 1, true).input.z).toBe(1);
    expect(run(pilot, 3, () => new Vector3(0, 0, 6))).toBe(true);
  });

  it('ends a run that makes no headway, but not while it is down', () => {
    expect(run(createAutopilot(5), 10, () => new Vector3(0, 0, 1))).toBe(true);
    expect(run(createAutopilot(5), 10, () => new Vector3(0, 0, 1), false)).toBe(false);
  });

  it('goes on while it moves', () => {
    expect(run(createAutopilot(100), 10, (time) => new Vector3(0, 0, time))).toBe(false);
  });
});
