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

describe('stooping as the ground gets steeper', () => {
  it('bends over further and further, and goes over to all fours without a jump', () => {
    const station = STATIONS.find((each) => each.id === 'curve')!;
    const { walker, segments } = createWalker('humanoid', {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(station.x, 0, 0), heading: 0,
    });
    const [pelvis, chest] = ['pelvis', 'chest'].map((id) => segments.findIndex((s) => s.id === id));
    /** degrees the trunk is from upright, and whether on all fours */
    const ticks: { lean: number; isOnFours: boolean }[] = [];
    for (let i = 0; i < 10 * 60; i++) {
      walker.update(1 / 60, { x: 0, z: 1 });
      const poses = walker.pose();
      const trunk = poses[chest!]!.end.clone().sub(poses[pelvis!]!.start).normalize();
      ticks.push({ lean: (Math.acos(trunk.y) * 180) / Math.PI, isOnFours: !!walker.paws });
    }
    const change = ticks.findIndex((t) => t.isOnFours);
    const flat = ticks[60]!.lean;
    expect(ticks[change - 1]!.lean).toBeGreaterThan(flat + 25);
    const jumps = ticks.slice(60, change + 90).map((t, i, all) => (i ? Math.abs(t.lean - all[i - 1]!.lean) : 0));
    expect(Math.max(...jumps)).toBeLessThan(4);
  });
});

describe('from walking into climbing', () => {
  it.each(['tiger', 'chimpanzee', 'humanoidAllFours', 'humanoid'] as const)('keeps its hips where they are going: %s', (animal) => {
    const station = STATIONS.find((each) => each.id === 'curve')!;
    const { walker, segments } = createWalker(animal, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(station.x, 0, 0), heading: 0,
    });
    const pelvis = segments.findIndex((s) => s.id === 'pelvis');
    const hips: Vector3[] = [];
    let worst = 0;
    for (let i = 0; i < 9 * 60; i++) {
      walker.update(1 / 60, { x: 0, z: 1 });
      hips.push(walker.pose()[pelvis]!.start.clone());
      const [a, b, c] = hips.slice(-3);
      // out and back again within a tick
      if (c && walker.center.y < 4) worst = Math.max(worst, b!.distanceTo(a!.clone().add(c).multiplyScalar(0.5)));
    }
    expect(worst).toBeLessThan(0.08);
  });
});

describe('when going upright is switched off', () => {
  it('goes on all fours on level ground, and stands up again once allowed', () => {
    const station = STATIONS.find((each) => each.id === 'curve')!;
    const { walker } = createWalker('humanoid', {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(station.x, 0, -3), heading: 0,
    });
    const step = (): void => {
      // as long as going down or rearing up takes it
      for (let i = 0; i < 180; i++) walker.update(1 / 60, { x: 0, z: 0 });
    };
    step();
    expect(walker.paws).toBeUndefined();
    walker.setUpright!(false);
    step();
    expect(walker.paws).toBeDefined();
    walker.setUpright!(true);
    step();
    expect(walker.paws).toBeUndefined();
  });
});
