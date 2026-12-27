import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ANT_WINGED } from '../shared/ants';
import { GRAVITY } from '../shared/constants';
import { createTestFloor } from '../world/test-floor';
import { createCreature, type Creature, type MoveInput } from './creature';

const DT = 1 / 60;
const { chargeTime } = ANT_WINGED.movement;
const { unfoldTime, spinUpTime } = ANT_WINGED.wingbeat!;
/** a wall across the way, its near face at this z */
const WALL = 4;

beforeAll(async () => RAPIER.init());

const stand = (): Creature => {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  world.createCollider(RAPIER.ColliderDesc.cuboid(10, 10, 0.1).setTranslation(0, 10, WALL + 0.1));
  world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.1, 1).setTranslation(0, 1.1, -1.3));
  world.step();
  return createCreature({ rapier: RAPIER, world, definition: ANT_WINGED });
};
const run = (creature: Creature, seconds: number, input: MoveInput = { x: 0, z: 0 }): void => {
  for (let t = 0; t < seconds; t += DT) creature.update(DT, input);
};
const takeOff = (): Creature => {
  const ant = stand();
  for (let t = 0; t < chargeTime + unfoldTime + spinUpTime + 0.2; t += DT) {
    ant.charge();
    ant.update(DT);
  }
  ant.release(null);
  return ant;
};
const body = (creature: Creature): Vector3 => creature.pose.bodyNodes[0]!.clone();

describe('flying', () => {
  it('takes off after the flight preparation and hovers with beating wings', () => {
    const ant = takeOff();
    expect(ant.mode).toBe('flying');
    run(ant, 2);
    const at = body(ant);
    run(ant, 1);
    expect(ant.mode).toBe('flying');
    expect(at.y).toBeGreaterThan(ANT_WINGED.stanceHeight * 2);
    expect(body(ant).distanceTo(at)).toBeLessThan(0.01);
    expect(ant.pose.wings[0]!.blur).toBe(1);
  });

  it('flies where it is steered, and climbs and sinks', () => {
    const ant = takeOff();
    run(ant, 1);
    const start = body(ant);
    run(ant, 0.5, { x: 1, z: 0 });
    expect(body(ant).x - start.x).toBeGreaterThan(0.5);
    const heading = new Vector3(0, 0, 1).applyQuaternion(ant.pose.orientation);
    expect(heading.x).toBeGreaterThan(0.8);
    const high = body(ant).y;
    run(ant, 0.5, { x: 0, y: 1, z: 0 });
    expect(body(ant).y).toBeGreaterThan(high + 0.5);
  });

  it('passes neither the floor nor a wall', () => {
    const ant = takeOff();
    run(ant, 2);
    for (let t = 0; t < 3; t += DT) {
      ant.update(DT, { x: 0, y: -1, z: 1, isSprinting: true });
      expect(body(ant).y).toBeGreaterThan(ANT_WINGED.stanceHeight * 0.5);
      expect(body(ant).z).toBeLessThan(WALL);
    }
  });

  it('takes off by itself once the preparation is complete', () => {
    const ant = stand();
    for (let t = 0; t < chargeTime + unfoldTime + spinUpTime + 0.2; t += DT) {
      ant.charge();
      ant.update(DT);
    }
    expect(ant.mode).toBe('flying');
  });

  it.each([
    ['wall', new Vector3(0, 0.8, WALL), new Vector3(0, 0, -1), 1],
    ['ceiling', new Vector3(0, 1, -0.7), new Vector3(0, -1, 0), 0],
  ])('takes off from a %s, pushes away and turns belly down', (_surface, point, normal, walk) => {
    const ant = stand();
    // within reach of a jump
    while (walk && body(ant).z < WALL - 1.5) ant.update(DT, { x: 0, z: walk });
    run(ant, 0.5);
    expect(ant.jump(point, normal)).toBe(true);
    run(ant, 2);
    expect(ant.mode).toBe('attached');
    const held = body(ant);
    for (let t = 0; t < chargeTime + unfoldTime + spinUpTime + 0.2; t += DT) {
      ant.charge();
      ant.update(DT);
    }
    ant.release(null);
    run(ant, 2);
    expect(ant.mode).toBe('flying');
    expect(body(ant).sub(held).dot(normal)).toBeGreaterThan(0.1);
    expect(new Vector3(0, 1, 0).applyQuaternion(ant.pose.orientation).y).toBeGreaterThan(0.95);
  });

  it('falls when let go and lands on its feet, wings folded', () => {
    const ant = takeOff();
    run(ant, 1, { x: 0, y: 1, z: 0 });
    ant.letGo();
    expect(ant.mode).toBe('airborne');
    run(ant, 3);
    expect(ant.mode).toBe('attached');
    expect(ant.preparation).toBe(0);
  });

  it('stays in place relative to a shifted origin', () => {
    const ant = takeOff();
    const at = body(ant);
    ant.shift(100, -50);
    expect(body(ant).distanceTo(at.add(new Vector3(-100, 0, 50)))).toBeLessThan(1e-6);
  });
});
