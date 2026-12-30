import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../app/test-animals';
import { createTestFloor } from '../../world/test-floor';

const DT = 1 / 60;

describe('running on the hind legs', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const)('flies only briefly from foot to foot: %s', (animal) => {
    const { walker, segments } = createTestWalker(animal, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    const feet = ['Left', 'Right'].map((side) => segments.findIndex((s) => s.id === `hindToes${side}`));
    walker.setUpright!(true);
    // how high a toe bone is when its foot stands
    let ground: number[] = [];
    let flight = 0;
    let longest = 0;
    for (let i = 0; i < 600; i++) {
      walker.update(DT, i < 180 ? { x: 0, z: 0 } : { x: 0, z: 1, isSprinting: true });
      const poses = walker.pose();
      const heights = feet.map((foot) => poses[foot]!.start.y);
      if (i === 179) ground = heights;
      if (i < 270) continue;
      const clear = segments[feet[0]!]!.definition.length * 2;
      flight = heights.every((y, k) => y > ground[k]! + clear) ? flight + DT : 0;
      longest = Math.max(longest, flight);
    }
    expect(longest).toBeLessThan(0.17);
  });
});
