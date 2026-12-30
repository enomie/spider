import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);
const DT = 1 / 60;
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

/** the view looks along +z; moves by (x, z) and records how the feet behaved */
function play(x: number, z: number, seconds = 4, isSprinting = false) {
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3() });
  const input = { x, z, facing: { x: 0, z: 1 }, isFacingView: true, isSprinting };
  let slide = 0;
  let narrowest = Infinity;
  let widest = 0;
  let stretch = 0;
  const before = humanoid.feet.map((foot) => ({ point: foot.point.clone(), isSwinging: foot.isSwinging }));
  for (let i = 0; i < seconds / DT; i++) {
    humanoid.update(DT, input);
    const pose = humanoid.pose();
    humanoid.feet.forEach((foot, k) => {
      const last = before[k]!;
      if (!foot.isSwinging && !last.isSwinging) slide = Math.max(slide, foot.point.distanceTo(last.point));
      last.point.copy(foot.point);
      last.isSwinging = foot.isSwinging;
    });
    const [left, right] = humanoid.feet;
    // the left foot stays on the left, +x when it faces +z
    narrowest = Math.min(narrowest, left!.point.x - right!.point.x);
    widest = Math.max(widest, left!.point.x - right!.point.x);
    for (const side of ['Left', 'Right']) {
      const hip = pose[at(`thigh${side}`)]!.start;
      stretch = Math.max(stretch, hip.distanceTo(pose[at(`shank${side}`)]!.end));
    }
  }
  return { humanoid, slide, narrowest, widest, stretch };
}
const legLength = segments[at('thighLeft')]!.definition.length + segments[at('shankLeft')]!.definition.length;

describe('humanoid moving while looking elsewhere', () => {
  it.each([
    ['back', 0, -1],
    ['left', 1, 0],
    ['right', -1, 0],
    ['back and left', Math.SQRT1_2, -Math.SQRT1_2],
  ])('walks %s and keeps looking ahead, slower than forward', (_, x, z) => {
    const forward = play(0, 1).humanoid.position.z;
    const { humanoid, slide, narrowest, widest, stretch } = play(x, z);
    expect(humanoid.heading).toBeCloseTo(0, 2);
    const way = humanoid.position.x * x + humanoid.position.z * z;
    expect(way).toBeGreaterThan(1.5);
    expect(way).toBeLessThan(forward * 0.9);
    // no splits: side to side the feet stay near
    expect(widest).toBeLessThan(0.65);
    expect(slide).toBeLessThan(0.02);
    expect(narrowest).toBeGreaterThan(0.03);
    expect(stretch).toBeLessThan(legLength * 1.001);
  });

  it('runs only ahead', () => {
    expect(play(0, 1, 4, true).humanoid.speed).toBeGreaterThan(3);
    expect(play(0, -1, 4, true).humanoid.speed).toBeLessThan(1.3);
    expect(play(1, 0, 4, true).humanoid.speed).toBeLessThan(1.3);
  });

  it('turns to the view standing', () => {
    const { humanoid } = play(0, 0, 0.1);
    for (let i = 0; i < 2 / DT; i++) humanoid.update(DT, { x: 0, z: 0, facing: { x: 1, z: 0 }, isFacingView: true });
    expect(humanoid.heading).toBeCloseTo(Math.PI / 2, 2);
    expect(Math.hypot(humanoid.position.x, humanoid.position.z)).toBeLessThan(0.15);
  });
});
