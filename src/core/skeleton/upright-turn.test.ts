import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';

describe('turning on the hind legs', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const)('keeps the back straight sideways: %s', (animal) => {
    const { walker, segments } = createTestWalker(animal, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    const at = (id: string) => segments.findIndex((s) => s.id === id);
    walker.setUpright!(true);
    let worst = 0;
    for (let i = 0; i < 420; i++) {
      // it rises first, then walks a circle
      const way = Math.max(0, i - 180) * 0.015;
      walker.update(1 / 60, i < 180 ? { x: 0, z: 0 } : { x: Math.sin(way), z: Math.cos(way) });
      const poses = walker.pose();
      if (i < 240) continue;
      const left = new Vector3(Math.cos(walker.heading), 0, -Math.sin(walker.heading));
      const lean = (id: string) => (Math.asin(poses[at(id)]!.end.clone().sub(poses[at(id)]!.start).normalize().dot(left)) * 180) / Math.PI;
      worst = Math.max(worst, Math.abs(lean('chest') - lean('pelvis')));
    }
    expect(worst).toBeLessThan(5);
  });
});
