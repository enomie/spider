import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../world/test-floor';
import { createSegmentVolume } from './body-volume';
import { createPenetration } from './penetration';

describe('penetration measure', () => {
  let measure: ReturnType<typeof createPenetration>;
  beforeAll(async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    // a thin rod across, well above the floor
    world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.005, 0.005).setTranslation(0, 1, 0));
    world.step();
    measure = createPenetration(RAPIER, world);
  });

  const volume = (box?: readonly [number, number]) =>
    createSegmentVolume(
      [{ parent: -1, length: 0.6, thickness: [0.05, 0.05], box, mass: 1, frame: new Quaternion(), joint: { isHinge: true, bend: [0, 0], twist: [0, 0], side: [0, 0] } }],
      () => ({ name: 'segment', kind: 'leg', index: 0, segment: 0 }),
    );
  /** a segment along z at this height, or along x turned flat */
  const depthAt = (y: number, box?: readonly [number, number]): number => {
    const { parts, place } = volume(box);
    const orientation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    place(0, { start: new Vector3(0, y, -0.3), end: new Vector3(0, y, 0.3), orientation });
    return measure.deepest(parts).depth;
  };

  it('is zero for a clear segment', () => {
    expect(depthAt(0.5)).toBe(0);
  });
  it('tells how far a segment reaches into the ground, also from below it', () => {
    expect(depthAt(0.02)).toBeCloseTo(0.03, 4);
    expect(depthAt(-0.1)).toBeCloseTo(0.15, 4);
  });
  it('finds a rod thinner than the segment, between its ends', () => {
    expect(depthAt(1.03)).toBeCloseTo(0.025, 4);
  });
  it('measures a body node as an ellipsoid', () => {
    expect(depthAt(0.1, [0.4, 0.3])).toBeCloseTo(0.05, 4);
  });
});
