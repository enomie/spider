import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createBreakableTrees } from './breakable-trees';
import { growTree, TREES } from './tree';

const stem = growTree(TREES.young, () => 0);
/** a point on the trunk, a few segments up */
const trunk = stem[4]!.position;
/** from the far side, where the old tree is not in the way */
const ASIDE = new Vector3(-1, 0, 0);

describe('breakable trees', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  const create = () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const trees = createBreakableTrees(RAPIER, world, () => 0);
    world.step();
    const shoot = () => trees.hit(trunk.clone().addScaledVector(ASIDE, -5), ASIDE);
    /** whether there is solid wood at a point */
    const isSolid = (point: Vector3) => world.projectPoint(point, true)?.isInside ?? false;
    const settle = () => {
      for (let time = 0; time < 12; time += 1 / 60) trees.update(1 / 60);
    };
    return { world, trees, shoot, isSolid, settle };
  };
  /** shoots the trunk until it breaks; returns the shots it took */
  const fell = (shoot: () => ReturnType<ReturnType<typeof createBreakableTrees>['hit']>): number => {
    for (let shots = 1; shots < 100; shots++) if (shoot()!.strike()) return shots;
    throw new Error('does not break');
  };
  const top = stem.filter((node) => node.order === 0).at(-1)!.position;

  it('finds a tree in the way of a shot, and nothing beside them', () => {
    const { trees, shoot } = create();
    expect(shoot()).not.toBeNull();
    expect(trees.hit(new Vector3(100, 2, 100), ASIDE)).toBeNull();
  });

  it('needs several shots for a thick trunk, and keeps it standing until the last', () => {
    const { trees, shoot, isSolid } = create();
    expect(shoot()!.strike()).toBe(false);
    expect(trees.pieces()).toHaveLength(0);
    expect(isSolid(stem[8]!.position)).toBe(true);
    expect(fell(shoot)).toBeGreaterThan(1);
    expect(trees.pieces()).toHaveLength(1);
  });

  it('takes the wood above the break off at once', () => {
    const { shoot, isSolid } = create();
    const above = stem[8]!.position;
    expect(isSolid(above)).toBe(true);
    fell(shoot);
    expect(isSolid(above)).toBe(false);
    expect(isSolid(stem[2]!.position)).toBe(true);
  });

  it('lets the broken piece topple and come to rest on the ground, solid again', () => {
    const { world, trees, shoot, settle } = create();
    fell(shoot);
    const [piece] = trees.pieces();
    expect(piece!.isResting).toBe(false);
    settle();
    expect(piece!.isResting).toBe(true);
    expect(piece!.highest()).toBeLessThan(top.y * 0.7);
    expect(piece!.lowest()).toBeGreaterThan(-0.3);
    expect(world.colliders.len()).toBeGreaterThan(0);
  });

  it('stands whole again once healed', () => {
    const { trees, shoot, isSolid, settle } = create();
    fell(shoot);
    settle();
    trees.heal();
    expect(trees.pieces()).toHaveLength(0);
    expect(isSolid(stem[8]!.position)).toBe(true);
  });
});
