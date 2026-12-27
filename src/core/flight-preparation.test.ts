import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ANT_WINGED, ANT_WORKER } from '../shared/ants';
import { GRAVITY } from '../shared/constants';
import type { CreatureDefinition } from '../shared/creature-definition';
import { createTestFloor } from '../world/test-floor';
import { createCreature, type Creature } from './creature';

const DT = 1 / 60;

beforeAll(async () => RAPIER.init());

const stand = (definition: CreatureDefinition): Creature => {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  return createCreature({ rapier: RAPIER, world, definition });
};
const hold = (creature: Creature, seconds: number): void => {
  for (let t = 0; t < seconds; t += DT) {
    creature.charge();
    creature.update(DT);
  }
};
const { chargeTime } = ANT_WINGED.movement;
const { unfoldTime, spinUpTime } = ANT_WINGED.wingbeat!;
const tipHeight = (creature: Creature): number => creature.pose.wings[0]!.points[2]!.y - creature.pose.bodyNodes[1]!.y;

describe('flight preparation', () => {
  it('starts only when the jump is fully charged', () => {
    const ant = stand(ANT_WINGED);
    hold(ant, chargeTime * 0.9);
    expect(ant.preparation).toBe(0);
    hold(ant, unfoldTime + spinUpTime + 0.2);
    expect(ant.preparation).toBe(1);
    expect(ant.pose.wings[0]!.blur).toBe(1);
  });

  it('ends with a normal jump on an early release, and the wings fold', () => {
    const ant = stand(ANT_WINGED);
    hold(ant, chargeTime + unfoldTime + 0.1);
    const open = tipHeight(ant);
    ant.release(null);
    expect(ant.mode).toBe('airborne');
    for (let t = 0; t < 2; t += DT) ant.update(DT, { x: 0, z: 0 });
    expect(ant.preparation).toBe(0);
    expect(tipHeight(ant)).not.toBeCloseTo(open);
  });

  it('does not exist without wings', () => {
    const ant = stand(ANT_WORKER);
    hold(ant, chargeTime + 1);
    expect(ant.preparation).toBe(0);
    expect(ant.pose.wings).toHaveLength(0);
  });

  it('keeps the wings on the body when the origin shifts', () => {
    const ant = stand(ANT_WINGED);
    const gap = () => new Vector3().subVectors(ant.pose.wings[0]!.points[2]!, ant.pose.bodyNodes[1]!);
    const before = gap();
    ant.shift(100, -50);
    expect(gap().distanceTo(before)).toBeLessThan(1e-6);
  });
});
