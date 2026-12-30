import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSurface } from '../core/surface';
import { createObstacleCourse } from './obstacle-course';
import { refreshColliders } from './refresh-colliders';
import { COURSE_FLOOR, STATIONS } from './test-course';

beforeAll(async () => {
  await RAPIER.init();
});

describe('test course', () => {
  const build = () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createObstacleCourse(RAPIER, world, undefined, [COURSE_FLOOR, ...STATIONS.flatMap(({ blocks }) => blocks)]);
    refreshColliders(world);
    return createSurface(RAPIER, world);
  };

  it('has free flat floor at every start', () => {
    const surface = build();
    for (const { x, id } of STATIONS) expect(surface.groundBelow(new Vector3(x, 0, 0), 5, 1), id).toBeCloseTo(0, 3);
  });

  it('leads ramps up to the height of the platform behind them', () => {
    const surface = build();
    const { x } = STATIONS.find(({ id }) => id === 'ramps')!;
    expect(surface.groundBelow(new Vector3(x, 0, 3.5), 5, 1)).toBeCloseTo(0.4, 2);
    expect(surface.groundBelow(new Vector3(x, 0, 5.5), 5, 1)).toBeCloseTo(0.8, 2);
  });
});
