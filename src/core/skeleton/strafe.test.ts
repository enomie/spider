import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';

const ANIMALS = ['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const;
/** looking along +z */
const FACING = { x: 0, z: 1 };

describe('going any way while facing the view', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  const create = (animal: (typeof ANIMALS)[number], isUpright: boolean, into = world) => {
    const made = createTestWalker(animal, { rapier: RAPIER, world: into, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0, isOnAllFours: true });
    if (isUpright) made.walker.setUpright!(true);
    for (let i = 0; i < 240; i++) made.walker.update(1 / 60, { x: 0, z: 0 });
    return made;
  };

  describe.each([false, true])('reared up: %s', (isUpright) => {
    it.each(ANIMALS.flatMap((animal) => [[animal, 'aside', 1, 0], [animal, 'back', 0, -1], [animal, 'ahead and aside', 0.71, 0.71]] as const))(
      '%s goes %s and keeps facing ahead', (animal, _, x, z) => {
        const { walker } = create(animal, isUpright);
        const start = walker.position.clone();
        for (let i = 0; i < 240; i++) walker.update(1 / 60, { x, z, facing: FACING, isFacingView: true });
        const moved = walker.position.clone().sub(start).setY(0);
        expect(Math.abs(walker.heading)).toBeLessThan(0.15);
        expect(moved.length()).toBeGreaterThan(animal === 'gecko' ? 0.05 : 0.5);
        expect(moved.normalize().dot(new Vector3(x, 0, z).normalize())).toBeGreaterThan(0.97);
      });
  });

  it.each(ANIMALS)('%s going aside stops before a wall, nothing inside it', (animal) => {
    const walled = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, walled);
    walled.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 2, 5).setTranslation(2.5, 2, 0));
    walled.step();
    const { walker } = create(animal, false, walled);
    let furthest = 0;
    for (let i = 0; i < 900; i++) {
      walker.update(1 / 60, { x: 1, z: 0, facing: FACING, isFacingView: true });
      for (const { start, end } of walker.pose()) furthest = Math.max(furthest, start.x, end.x);
    }
    expect(furthest).toBeLessThan(2);
  });
});
