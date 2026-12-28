import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../../shared/skeleton/chimpanzee-motion';
import { GECKO } from '../../shared/skeleton/gecko';
import { TIGER } from '../../shared/skeleton/tiger';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';
import { createGecko } from './gecko-walker';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';

/** the face of the wall all climb */
const FACE = 2.75;
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [{ size: [3, 8, 0.5], position: [20, 4, FACE + 0.25] }]);
  world.step();
});

const ANIMALS = {
  tiger: {
    make: () => createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments: buildSkeleton(TIGER), position: new Vector3(20, 0, 0) }),
    ids: buildSkeleton(TIGER), tip: 'frontTips2', seconds: 6, chest: 0.52, gap: 0.015,
  },
  chimpanzee: {
    make: () => createLocomotion({ rapier: RAPIER, world, definition: CHIMPANZEE, animal: CHIMPANZEE_MOTION, segments: buildSkeleton(CHIMPANZEE), position: new Vector3(20, 0, 0) }),
    ids: buildSkeleton(CHIMPANZEE), tip: 'frontTips2', seconds: 8, chest: 0.35, gap: 0.015,
  },
  gecko: {
    make: () => createGecko(RAPIER, world, new Vector3(20, 0, FACE - 0.3)),
    ids: buildSkeleton(GECKO), tip: 'frontTips', seconds: 6, chest: 0.035, gap: 0.003,
  },
};

describe('climbing a wall', () => {
  it.each(Object.keys(ANIMALS) as (keyof typeof ANIMALS)[])('keeps close and lays its digits on it: %s', (name) => {
    const { make, ids, tip, seconds, chest, gap } = ANIMALS[name];
    const animal = make();
    const at = (id: string) => ids.findIndex((s) => s.id === id);
    const radius = ids[at(`${tip}Left`)]!.definition.thickness[1];
    const off: number[] = [];
    const tips: number[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      animal.update(1 / 60, { x: 0, z: 1 });
      const poses = animal.pose();
      if (animal.up.z > -0.95 || animal.center.y < 0.3 * chest * 10) continue;
      off.push(FACE - poses[at('chest')]!.start.z);
      for (const [k, side] of ['Left', 'Right'].entries()) {
        // a paw that has stood long enough to have closed
        if (animal.paws[k]!.isSwinging || animal.paws[k]!.claws < 0.99) continue;
        tips.push(Math.abs(FACE - poses[at(`${tip}${side}`)]!.end.z - radius));
      }
    }
    const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;
    expect(off.length).toBeGreaterThan(30);
    expect(median(off)).toBeLessThan(chest);
    expect(median(tips)).toBeLessThan(gap);
  });
});

describe('letting go', () => {
  it.each(Object.keys(ANIMALS) as (keyof typeof ANIMALS)[])('drops from a wall to the floor: %s', (name) => {
    const { make, seconds, chest } = ANIMALS[name];
    const animal = make();
    for (let i = 0; i < seconds * 60; i++) animal.update(1 / 60, { x: 0, z: 1 });
    expect(animal.up.z).toBeLessThan(-0.95);
    const height = animal.center.y;
    animal.letGo();
    expect(animal.isAirborne).toBe(true);
    for (let i = 0; i < 180; i++) animal.update(1 / 60, { x: 0, z: 0 });
    expect(animal.isAirborne).toBe(false);
    expect(animal.up.y).toBeGreaterThan(0.9);
    expect(animal.center.y).toBeLessThan(Math.min(height, 2 * chest));
  });
});
