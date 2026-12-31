import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse, type Block } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { TIGER } from '../../shared/skeleton/tiger';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';
import { TICK } from '../../bench/test-bench';

const segments = buildSkeleton(TIGER);
const BEAM: Block = { size: [0.19, 8], position: [20, 0.6, 3], rotation: [Math.PI / 2, 0, 0] };
const LEDGE: Block = { size: [3, 0.8, 3], position: [30, 0.4, 3] };

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [BEAM, LEDGE]);
  world.step();
});

function walk(start: Vector3, seconds: number) {
  const tiger = createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments, position: start });
  const held: Vector3[] = [];
  let top = 0;
  for (let tick = 0; tick < (seconds + 1) / TICK; tick++) {
    tiger.update(TICK, { x: 0, z: tick < seconds / TICK ? 1 : 0 });
    for (const paw of tiger.paws) if (paw.isGripping && !paw.isSwinging) held.push(paw.point.clone());
    top = Math.max(top, tiger.center.y);
  }
  return { tiger, held, top };
}

describe('tiger grasping', () => {
  it('puts its paws on top of a branch narrower than its stance', () => {
    const { tiger } = walk(new Vector3(20, 0.8, 0), 1);
    for (const paw of tiger.paws) expect(Math.abs(paw.point.x - 20), paw.name).toBeLessThan(0.19);
  });

  it('grasps the branch it walks along', () => {
    expect(walk(new Vector3(20, 0.8, 0), 1).held.length).toBeGreaterThan(20);
  });

  it('takes hold of a ledge and pulls itself up', () => {
    const { held, top } = walk(new Vector3(30, 0, 0), 2.2);
    expect(held.some((p) => Math.abs(p.y - 0.8) < 0.15)).toBe(true);
    expect(top).toBeGreaterThan(1.3);
  });

  it('grasps nothing on open ground', () => {
    expect(walk(new Vector3(10, 0, 0), 1).held.length).toBe(0);
  });
});
