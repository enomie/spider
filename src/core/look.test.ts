import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRAVITY } from '../shared/constants';
import { SHORE_CRAB } from '../shared/crabs';
import { createTestFloor } from '../world/test-floor';
import { createCreature, PRESETS, type CreatureDefinition } from './';

beforeAll(() => RAPIER.init());

const settled = (definition: CreatureDefinition, toward: Vector3 | null) => {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  const creature = createCreature({ rapier: RAPIER, world, definition });
  creature.look(toward);
  for (let i = 0; i < 240; i++) creature.update(1 / 60);
  return creature.pose;
};
const angleTo = (pose: ReturnType<typeof settled>, point: Vector3) =>
  new Vector3(0, 0, 1).applyQuaternion(pose.orientation).setY(0).angleTo(point.clone().setY(0));

describe('looking', () => {
  it('turns the whole standing creature toward the point, stepping around', () => {
    const point = new Vector3(3, 0, -2);
    const before = settled(PRESETS[0]!, null);
    const after = settled(PRESETS[0]!, point);
    expect(angleTo(after, point)).toBeLessThan(0.15);
    expect(after.legs[0]!.foot.distanceTo(before.legs[0]!.foot)).toBeGreaterThan(0.3);
    expect(after.legs.every((leg) => !leg.isSwinging)).toBe(true);
  });

  it('stays put for a point nearly ahead', () => {
    const point = new Vector3(0.4, 0, 3);
    expect(angleTo(settled(PRESETS[0]!, point), new Vector3(0, 0, 1))).toBeLessThan(0.01);
  });

  it('swivels only the eye stalks of a sideways walker', () => {
    const point = new Vector3(0, 0.3, -3);
    const eyes = (pose: ReturnType<typeof settled>) => pose.appendages.slice(-2).map(({ points }) => points.at(-1)!.z);
    const neutral = eyes(settled(SHORE_CRAB, null));
    const pose = settled(SHORE_CRAB, point);
    expect(angleTo(pose, new Vector3(0, 0, 1))).toBeLessThan(0.01);
    eyes(pose).forEach((z, i) => expect(z).toBeLessThan(neutral[i]! - 0.03));
  });
});
