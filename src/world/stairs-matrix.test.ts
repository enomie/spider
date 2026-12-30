import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createWalker } from '../app/animal-walkers';
import { COMPARED_SIZES } from '../app/compared-sizes';
import { createObstacleCourse } from './obstacle-course';
import { refreshColliders } from './refresh-colliders';
import { COURSE_FLOOR, STATIONS } from './test-course';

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
    const { walker } = createWalker(name, { rapier: RAPIER, world, proportions, position: new Vector3(x, 0, 0), heading: 0 });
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
