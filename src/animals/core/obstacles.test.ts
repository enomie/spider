import { Box3, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TIGER } from '../shared/tiger';
import type { Sight } from './jumping';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';

const DT = 1 / 60;
const segments = buildSkeleton(TIGER);
const AHEAD = { x: 0, z: 1, facing: { x: 0, z: 1 } };

/** a block across the way, its face at z = 3 */
function world(height: number, depth = 3) {
  const box = new Box3(new Vector3(-1.5, 0, 3), new Vector3(1.5, height, 3 + depth));
  const sight: Sight = {
    cast(from, to, point, normal) {
      const way = new Vector3().subVectors(to, from);
      const length = way.length();
      const ray = new Ray(from, way.normalize());
      // like the physics world, a ray from inside reports nothing
      if (box.containsPoint(from) || !ray.intersectBox(box, point) || point.distanceTo(from) > length) return false;
      const face = (['x', 'y', 'z'] as const).flatMap((axis) => [
        { axis, sign: -1, gap: Math.abs(point[axis] - box.min[axis]) },
        { axis, sign: 1, gap: Math.abs(point[axis] - box.max[axis]) },
      ]).sort((a, b) => a.gap - b.gap)[0]!;
      normal?.set(0, 0, 0).setComponent('xyz'.indexOf(face.axis), face.sign);
      return true;
    },
    distanceTo: (point) => box.distanceToPoint(point),
  };
  const probe = (x: number, z: number, from: number) =>
    x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z && from >= height ? height : 0;
  return createLocomotion(TIGER, segments, probe, new Vector3(), sight);
}

/** walks ahead and reports the highest the hips got, and whether they were ever inside the block */
function walk(tiger: ReturnType<typeof createLocomotion>, seconds: number, height: number) {
  let top = 0;
  let isInside = false;
  let hasClimbed = false;
  for (let tick = 0; tick < seconds / DT; tick++) {
    tiger.update(DT, AHEAD);
    tiger.pose();
    const { y, z } = tiger.position;
    top = Math.max(top, y);
    hasClimbed ||= tiger.isClimbing;
    isInside ||= !tiger.isAirborne && z > 3.1 && z < 5.9 && y < height;
  }
  return { top, isInside, hasClimbed };
}

describe('tiger at obstacles', () => {
  it.each([0.8, 1.4])('gets onto a block %d high without passing through it', (height) => {
    const tiger = world(height);
    const { isInside, top } = walk(tiger, 4.5, height);
    expect(isInside).toBe(false);
    expect(top).toBeGreaterThan(height + 0.5);
  });

  it('climbs a tall wall bound by bound and over the top', () => {
    const tiger = world(3.2);
    const { isInside, hasClimbed, top } = walk(tiger, 9, 3.2);
    expect(hasClimbed).toBe(true);
    expect(isInside).toBe(false);
    expect(top).toBeGreaterThan(3.7);
  });

  it.each([0.8, 1.4, 3.2])('goes up %d without ever leaping: two paws always hold', (height) => {
    const tiger = world(height);
    let most = 0;
    for (let tick = 0; tick < 9 / DT && tiger.position.z < 4; tick++) {
      tiger.update(DT, AHEAD);
      most = Math.max(most, tiger.paws.filter((p) => p.isSwinging).length);
    }
    expect(tiger.position.z).toBeGreaterThan(3.5);
    expect(most).toBeLessThanOrEqual(2);
  });

  it('climbs a wall met side on to the camera', () => {
    const tiger = world(3.2);
    let top = 0;
    for (let tick = 0; tick < 12 / DT; tick++) {
      tiger.update(DT, { x: 0, z: 1, facing: { x: 1, z: 0 } });
      top = Math.max(top, tiger.position.y);
    }
    expect(top).toBeGreaterThan(3.7);
  });

  it('steps down from a high edge', () => {
    const tiger = world(1.4);
    walk(tiger, 12, 1.4);
    expect(tiger.position.z).toBeGreaterThan(7);
    expect(tiger.position.y).toBeLessThan(1);
  });

  it('stops before what it can neither climb nor stand on', () => {
    const tiger = world(1.2, 0.3);
    walk(tiger, 5, 1.2);
    expect(tiger.position.z).toBeLessThan(2.4);
  });
});
