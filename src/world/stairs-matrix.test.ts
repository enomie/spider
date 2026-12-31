import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { COMPARED_SIZES } from '../app/compared-sizes';
import { createObstacleCourse } from './obstacle-course';
import { refreshColliders } from './refresh-colliders';
import { COURSE_FLOOR, STATIONS } from './test-course';
import { createTestWalker } from '../bench/test-animals';

const DT = 1 / 60;
/** past the last stair */
const BEYOND = 10.5;

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createObstacleCourse(RAPIER, world, undefined, [COURSE_FLOOR, ...STATIONS.flatMap((s) => s.blocks)]);
  refreshColliders(world);
});

describe.for(['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const)('%s on the stairs, at the compared size', (name) => {
  it.for(['walk', 'run', 'duck', 'jump'])('gets over them: %s', { timeout: 60_000 }, (mode) => {
    const x = STATIONS.find((s) => s.id === 'stairs')!.x;
    const proportions = { size: COMPARED_SIZES[name], legs: 1, trunk: 1 };
    const { walker } = createTestWalker(name, { rapier: RAPIER, world, proportions, position: new Vector3(x, 0, 0), heading: 0 });
    if (mode === 'duck') walker.toggleDuck?.();
    let charged = -1;
    for (let i = 0; i < 30 / DT && walker.position.z < BEYOND; i++) {
      if (mode === 'jump' && charged < 0 && walker.position.z > 1.8) {
        walker.charge();
        charged = i;
      }
      if (i === charged + 30) walker.release();
      walker.update(DT, { x: 0, z: 1, isSprinting: mode === 'run' });
      walker.pose();
    }
    expect(walker.position.z).toBeGreaterThanOrEqual(BEYOND);
    expect(Math.abs(walker.position.x - x)).toBeLessThan(0.3);
  });
});

describe('gecko on the stairs, stepping as planned', () => {
  it.for([['flat', false], ['flat', true], ['stairs', false], ['stairs', true]] as const)('moves without jolts on the %s, sprinting: %s', { timeout: 60_000 }, ([id, isSprinting]) => {
    const x = STATIONS.find((s) => s.id === id)!.x;
    const proportions = { size: COMPARED_SIZES.gecko, legs: 1, trunk: 1 };
    const { walker } = createTestWalker('gecko', { rapier: RAPIER, world, proportions, position: new Vector3(x, 0, 0), heading: 0 });
    const last: Vector3[][] = [];
    let jolts = 0;
    for (let i = 0; i < 25 / DT && walker.position.z < BEYOND; i++) {
      walker.update(DT, { x: 0, z: 1, isSprinting });
      const points = walker.pose().map((pose) => pose.end.clone().sub(walker.position as Vector3));
      // a bone end that changes its speed by this much within one frame jolts
      if (i > 1 / DT && last.length === 2 && points.some((point, k) => point.clone().addScaledVector(last[1]![k]!, -2).add(last[0]![k]!).length() > 0.12)) jolts++;
      last.push(points);
      if (last.length > 2) last.shift();
    }
    // before steps were planned it was 40 and more
    expect(jolts).toBeLessThan(15);
  });
});
