import { describe, expect, it } from 'vitest';
import { TIGER } from '../shared/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';

const DT = 1 / 60;
const segments = buildSkeleton(TIGER);
const RUN = { x: 0, z: 1, isSprinting: true };

/** the tail tip against the root of the tail: to the tiger's left, and up */
function tip(tiger: ReturnType<typeof createLocomotion>) {
  const poses = tiger.pose();
  const root = poses[segments.findIndex((s) => s.id === 'tail1')]!.start;
  const end = poses[segments.findIndex((s) => s.id === 'tail8')]!.end;
  const [x, z] = [end.x - root.x, end.z - root.z];
  return { left: x * Math.cos(tiger.heading) - z * Math.sin(tiger.heading), up: end.y - root.y };
}

function run(...stages: [seconds: number, input: typeof RUN][]) {
  const tiger = createLocomotion(TIGER, segments, () => 0);
  for (const [seconds, input] of stages) for (let tick = 0; tick < seconds / DT; tick++) tiger.update(DT, input);
  return tip(tiger);
}

describe('tiger tail', () => {
  it.each([1, -1] as const)('swings out against a turn at speed, to side %i', (side) => {
    const turn = { x: side, z: 0, isSprinting: true };
    const walked = run([3, { ...RUN, isSprinting: false }], [0.6, { ...turn, isSprinting: false }]);
    const ran = run([3, RUN], [0.6, turn]);
    // +x is to the left of a tiger heading along z
    expect((walked.left - ran.left) * side).toBeGreaterThan(0.15);
  });

  it('comes up while it brakes', () => {
    const steady = run([3, RUN]);
    const braking = run([3, RUN], [0.4, { x: 0, z: 0, isSprinting: false }]);
    expect(braking.up).toBeGreaterThan(steady.up + 0.15);
  });
});
