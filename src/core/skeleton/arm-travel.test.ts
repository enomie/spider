import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../bench/test-animals';
import { createTestWorld } from '../../world/test-world';
import { HAND_SPEED } from './arm-travel';

const DT = 1 / 60;

describe('the hands while rearing up and coming down', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    world = await createTestWorld(RAPIER);
  });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid:all-fours'] as const)('travel no faster than a hand moves: %s', (animal) => {
    const { walker, segments } = createTestWalker(animal, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0,
    });
    const at = (id: string) => segments.findIndex((s) => s.id === id);
    const arm = segments[at('upperArmLeft')]!.definition.length + segments[at('forearmLeft')]!.definition.length;
    let last: Vector3[] = [];
    let fastest = 0;
    for (let i = 0; i < 9 * 60; i++) {
      if (i === 60) walker.setUpright!(true);
      if (i === 300) walker.setUpright!(false);
      walker.update(DT, { x: 0, z: 0 });
      const poses = walker.pose();
      const chest = poses[at('chest')]!.orientation.clone().invert();
      // against its shoulder, in the chest's frame: what the body does is not the hand's own way
      const now = ['Left', 'Right'].map((side) => poses[at(`metacarpus${side}`)]!.start.clone().sub(poses[at(`upperArm${side}`)]!.start).applyQuaternion(chest));
      last.forEach((point, k) => (fastest = Math.max(fastest, point.distanceTo(now[k]!) / arm / DT)));
      last = now;
    }
    expect(fastest).toBeLessThan(HAND_SPEED * 1.05);
  });
});
