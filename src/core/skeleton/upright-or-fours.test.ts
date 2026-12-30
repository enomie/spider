import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createWalker } from '../../app/animal-walkers';
import { createObstacleCourse } from '../../world/obstacle-course';
import { COURSE_FLOOR, STATIONS } from '../../world/test-course';

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createObstacleCourse(RAPIER, world, () => 0, [COURSE_FLOOR, ...STATIONS.flatMap((station) => station.blocks)]);
  world.step();
});

/** walks the humanoid ahead on a station; how high it got, and how low its hands came over its feet */
function walk(id: string, seconds: number) {
  const station = STATIONS.find((each) => each.id === id)!;
  const { walker, segments } = createWalker('humanoid', {
    rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(station.x, 0, 0), heading: 0,
  });
  const hand = segments.findIndex((s) => s.id === 'frontToesLeft');
  let [top, onFours] = [0, 0];
  for (let i = 0; i < seconds * 60; i++) {
    walker.update(1 / 60, { x: 0, z: walker.position.z < station.end ? 1 : 0 });
    const poses = walker.pose();
    top = Math.max(top, walker.center.y);
    if (walker.paws && poses[hand]!.start.y >= 0) onFours++;
  }
  return { top, onFours, walker };
}

describe('the upright human at a slope', () => {
  it('goes down on all fours up a ramp that turns upright, and stands up on top', () => {
    const { top, onFours, walker } = walk('curve', 25);
    expect(onFours).toBeGreaterThan(60);
    expect(top).toBeGreaterThan(5);
    expect(walker.paws).toBeUndefined();
  });

  it.each(['flat', 'stairs', 'wall'])('stays upright: %s', (id) => {
    expect(walk(id, 8).onFours).toBe(0);
  });
});
