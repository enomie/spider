import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { createForest } from './forest';
import { placementsOf, TILE_SIZE } from './forest-layout';

describe('forest', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('puts the same plants on the same tile, inside it, and none on the obstacle course', () => {
    expect(placementsOf(5, -3)).toEqual(placementsOf(5, -3));
    expect(placementsOf(5, -3)).not.toEqual(placementsOf(6, -3));
    for (const { x, z } of placementsOf(5, -3)) {
      expect(Math.floor(x / TILE_SIZE)).toBe(5);
      expect(Math.floor(z / TILE_SIZE)).toBe(-3);
    }
    expect(placementsOf(0, 0)).toEqual([]);
  });

  it('keeps the old look of a tile while the new one appears, then drops it', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const forest = createForest(RAPIER, world, () => 0, undefined, Infinity);
    const stand = (x: number, updates: number) => {
      for (let step = 0; step < updates; step++) forest.update(x, 0);
    };
    stand(500, 120);
    const settled = forest.root.children.length;
    // one tile further: levels change
    stand(500 + TILE_SIZE, 8);
    expect(forest.root.children.length).toBeGreaterThan(settled);
    stand(500 + TILE_SIZE, 200);
    expect(forest.root.children.length).toBeLessThan(settled + 10);
  });

  it('spreads the building of a tile over several frames when the budget is small', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const forest = createForest(RAPIER, world, () => 0, undefined, 0);
    let updates = 0;
    while (forest.root.children.length === 0 && updates < 500) {
      forest.update(500, 0);
      updates++;
    }
    expect(updates).toBeGreaterThan(3);
    expect(updates).toBeLessThan(500);
  });

  it('builds tiles around the creature and gives colliders only to the plants near it', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const forest = createForest(RAPIER, world, () => 0, undefined, Infinity);
    const walk = (x: number) => {
      // tiles are built one per update
      for (let step = 0; step < 60; step++) forest.update(x, 0);
    };
    walk(200);
    const tiles = forest.root.children.length;
    const near = world.colliders.len();
    expect(tiles).toBeGreaterThan(8);
    expect(near).toBeGreaterThan(0);
    walk(2000);
    expect(forest.root.children.length).toBeLessThanOrEqual(81);
    expect(world.colliders.len()).toBeGreaterThan(0);
    expect(world.colliders.len()).toBeLessThan(near * 3);
  });
});
