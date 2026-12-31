import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';

describe('turning after the view on the hind legs, standing', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const)('turns over its feet, not in a circle: %s', (animal) => {
    const { walker, segments } = createTestWalker(animal, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    const pelvis = segments.findIndex((s) => s.id === 'pelvis');
    const toes = segments.flatMap((segment, i) => (segment.definition.name === 'hindToes' ? [i] : []));
    /** the middle between its hind feet, on the floor */
    const stance = () => {
      const poses = walker.pose();
      return toes.reduce((sum, i) => sum.add(poses[i]!.end), new Vector3()).divideScalar(toes.length).setY(0);
    };
    walker.setUpright!(true);
    for (let i = 0; i < 240; i++) walker.update(1 / 60, { x: 0, z: 0 });
    const start = stance();
    const trunk = walker.pose()[pelvis]!.start.distanceTo(walker.pose()[segments.findIndex((s) => s.id === 'chest')]!.end);
    for (let i = 0; i < 360; i++) walker.update(1 / 60, { x: 0, z: 0, facing: { x: 1, z: 0 }, isFacingView: true });
    expect(walker.heading).toBeGreaterThan(1.4);
    // the feet step under it, and end where they were: the trunk has turned over them
    expect(stance().distanceTo(start) / trunk).toBeLessThan(0.25);
  });
});
