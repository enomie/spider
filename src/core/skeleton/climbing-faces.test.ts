/** Trees and rock faces are climbed on all fours, by every backboned animal from the same code. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { RADIANS } from '../math';
import { computePose } from './skeleton';
import { createObstacleCourse, type Block } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { createTestWalker } from '../../bench/test-animals';

const FACES = {
  trunk: { size: [0.45, 8], position: [20, 4, 3] },
  thinTrunk: { size: [0.25, 8], position: [20, 4, 3] },
  leaningTrunk: { size: [0.4, 8], position: [20, 3.8, 3.3], rotation: [0.14, 0, 0] },
  rockSlab: { size: [3, 8, 1], position: [20, 3.6, 4], rotation: [0.3, 0, 0] },
  rockOverhang: { size: [3, 8, 1], position: [20, 4, 3.6], rotation: [-0.2, 0.2, 0] },
} satisfies Record<string, Block>;
const ANIMALS = ['gecko', 'tiger', 'chimpanzee', 'humanoid:all-fours'] as const;

const worlds = new Map<string, RAPIER.World>();
beforeAll(async () => {
  await RAPIER.init();
  for (const [name, block] of Object.entries(FACES)) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world, () => 0, [block]);
    world.step();
    worlds.set(name, world);
  }
});

describe('climbing trees and rock faces', () => {
  const cases = ANIMALS.flatMap((animal) => Object.keys(FACES).map((face) => ({ animal, face, name: `${animal} ${face}` })));

  it.each(cases)('gets up: $name', ({ animal, face }) => {
    // the gecko is small and slow, and starts close by
    const isSmall = animal === 'gecko';
    const { walker } = createTestWalker(animal, {
      rapier: RAPIER, world: worlds.get(face)!, proportions: { size: 1, legs: 1, trunk: 1 },
      position: new Vector3(20, 0, isSmall ? 1.6 : 0), heading: 0,
    });
    let top = 0;
    for (let i = 0; i < (isSmall ? 30 : 10) * 60 && top < 2; i++) {
      walker.update(1 / 60, { x: 0, z: 1 });
      top = Math.max(top, walker.center.y);
    }
    expect(top).toBeGreaterThan(2);
  });
});

describe('the head, climbing', () => {
  // the gecko lies flat on the face: its head has no room to come down, the wall holds it
  it.each(ANIMALS.filter((animal) => animal !== 'gecko'))('is held against the rearing of the trunk, not thrown back with it: %s', (animal) => {
    const { walker, segments } = createTestWalker(animal, {
      rapier: RAPIER, world: worlds.get('trunk')!, proportions: { size: 1, legs: 1, trunk: 1 },
      position: new Vector3(20, 0, 0), heading: 0,
    });
    const skull = segments.findIndex((s) => s.id === 'skull');
    const rest = computePose(segments, {}, new Vector3())[skull]!.orientation.clone().invert();
    const raised: number[] = [];
    for (let i = 0; i < 8 * 60; i++) {
      walker.update(1 / 60, { x: 0, z: 1 });
      const poses = walker.pose();
      if (walker.center.y < 1.5) continue;
      const face = new Vector3(0, 0, 1).applyQuaternion(poses[skull]!.orientation.clone().multiply(rest));
      raised.push(Math.asin(face.y) / RADIANS);
    }
    expect(raised.length).toBeGreaterThan(30);
    expect(raised.sort((a, b) => a - b)[raised.length >> 1]).toBeLessThan(60);
  });

  it('lies along the face on the gecko', () => {
    const { walker, segments } = createTestWalker('gecko', {
      rapier: RAPIER, world: worlds.get('trunk')!, proportions: { size: 1, legs: 1, trunk: 1 },
      position: new Vector3(20, 0, 1.6), heading: 0,
    });
    const skull = segments.findIndex((s) => s.id === 'skull');
    const off: number[] = [];
    for (let i = 0; i < 30 * 60; i++) {
      walker.update(1 / 60, { x: 0, z: 1 });
      const snout = walker.pose()[skull]!.end;
      if (walker.center.y > 1.5) off.push(Math.hypot(snout.x - 20, snout.z - 3) - FACES.trunk.size[0]!);
    }
    expect(off.length).toBeGreaterThan(30);
    expect(off.sort((a, b) => a - b)[off.length >> 1]).toBeLessThan(0.03);
  });
});
