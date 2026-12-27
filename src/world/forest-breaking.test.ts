import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createBreakableTrees } from './breakable-trees';
import { createForest } from './forest';
import { placementsOf, TILE_SIZE } from './forest-layout';

const AT = 500;
const SHOT = new Vector3(1, 0, 0);

describe('breaking plants of the forest', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  const create = () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const trees = createBreakableTrees(RAPIER, world, () => 0);
    const forest = createForest(RAPIER, world, () => 0, undefined, Infinity, trees);
    const run = () => {
      for (let step = 0; step < 150; step++) forest.update(AT, 0);
      world.step();
    };
    run();
    // a tree on the creature's tile, shot at from just beside its stem
    const { x, z } = placementsOf(Math.floor(AT / TILE_SIZE), 0).find(({ kind }) => kind === 'broadleaf' || kind === 'birch' || kind === 'spruce' || kind === 'pine' || kind === 'sapling')!;
    const origin = new Vector3(x - 3, 1, z);
    return { world, trees, forest, run, origin, shoot: () => forest.hit(origin, SHOT) };
  };

  it('finds a forest plant in the way of a shot', () => {
    const hit = create().shoot();
    expect(hit).not.toBeNull();
    expect(hit!.distance).toBeLessThan(3.5);
  });

  it('hands a plant that was hit over to the breakable ones, and no longer counts it as forest', () => {
    const { trees, shoot } = create();
    const before = trees.hit(new Vector3(AT - 1000, 1, 0), SHOT);
    const hit = shoot()!;
    hit.strike();
    const after = shoot();
    expect(after?.point.distanceTo(hit.point) ?? Infinity).toBeGreaterThan(0.01);
    expect(before).toBeNull();
    // the same ray now meets the plant among the breakable ones, until it is gone
    const own = trees.hit(hit.point.clone().addScaledVector(SHOT, -hit.distance), SHOT);
    expect(own !== null || trees.pieces().length > 0).toBe(true);
  });

  it('gives the plant back to the forest once healed', () => {
    const { trees, forest, run, shoot } = create();
    const distance = shoot()!.distance;
    shoot()!.strike();
    trees.heal();
    forest.heal();
    run();
    expect(shoot()!.distance).toBeCloseTo(distance, 3);
  });
});
