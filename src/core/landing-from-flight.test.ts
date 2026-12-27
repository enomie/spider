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
const { stanceHeight } = ANT_WINGED;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

beforeAll(async () => RAPIER.init());

/** a floor, a wall at z = 4 and a ceiling behind the start */
const flying = () => {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  world.createCollider(RAPIER.ColliderDesc.cuboid(10, 10, 0.1).setTranslation(0, 10, 4.1));
  world.createCollider(RAPIER.ColliderDesc.cuboid(1.5, 0.1, 1.5).setTranslation(0, 2.1, -3));
  world.step();
  const ant = createCreature({ rapier: RAPIER, world, definition: ANT_WINGED });
  for (let t = 0; t < chargeTime + unfoldTime + spinUpTime + 0.2; t += DT) {
    ant.charge();
    ant.update(DT);
  }
  ant.release(null);
  run(ant, 2);
  return { ant, world };
};
const run = (creature: Creature, seconds: number, input: MoveInput = { x: 0, z: 0 }): void => {
  for (let t = 0; t < seconds; t += DT) creature.update(DT, input);
};
const body = (creature: Creature): Vector3 => creature.pose.bodyNodes[0]!.clone();
const upOf = (creature: Creature): Vector3 => v(0, 1, 0).applyQuaternion(creature.pose.orientation);
/** flies until it holds a surface; returns the largest move of a foot in one frame near touch down */
const arrive = (creature: Creature): number => {
  let jump = 0;
  let previous = creature.pose.legs.map((leg) => leg.foot.clone());
  for (let t = 0; t < 8 && creature.mode === 'flying'; t += DT) {
    creature.update(DT);
    if (creature.perception.body.distance < stanceHeight * 2) {
      jump = Math.max(jump, ...creature.pose.legs.map((leg, i) => leg.foot.distanceTo(previous[i]!)));
    }
    previous = creature.pose.legs.map((leg) => leg.foot.clone());
  }
  run(creature, 0.6);
  return jump;
};

describe('landing from flight', () => {
  it.each([
    ['floor', v(1, 0, 1), v(0, 1, 0)],
    ['wall', v(0, 1.2, 4), v(0, 0, -1)],
    ['ceiling', v(0, 2, -2.5), v(0, -1, 0)],
  ])('lands on the %s on its feet, without snapping, and folds its wings', (_surface, point, normal) => {
    const { ant } = flying();
    expect(ant.canJump(point, normal)).toBe(true);
    ant.release({ point, normal });
    const snap = arrive(ant);
    expect(ant.mode).toBe('attached');
    expect(body(ant).distanceTo(point.clone().addScaledVector(normal, stanceHeight))).toBeLessThan(0.15);
    expect(upOf(ant).dot(normal)).toBeGreaterThan(0.9);
    expect(snap).toBeLessThan(0.2);
    for (const leg of ant.pose.legs) expect(leg.points.at(-1)!.distanceTo(leg.foot)).toBeLessThan(0.06);
    expect(ant.preparation).toBe(0);
  });

  it('lands on the ground below when nothing is aimed at', () => {
    const { ant } = flying();
    const at = body(ant);
    ant.release(null);
    arrive(ant);
    expect(ant.mode).toBe('attached');
    expect(body(ant).y).toBeCloseTo(stanceHeight, 1);
    expect(Math.hypot(body(ant).x - at.x, body(ant).z - at.z)).toBeLessThan(0.3);
  });

  it('breaks off on a move key pressed during the approach, not on one already held', () => {
    const { ant } = flying();
    const point = v(1, 0, 2);
    run(ant, 0.1, { x: 1, z: 0 });
    ant.release({ point, normal: v(0, 1, 0) });
    run(ant, 0.1, { x: 1, z: 0 });
    run(ant, 0.1);
    run(ant, 0.1, { x: -1, z: 0 });
    run(ant, 3);
    expect(ant.mode).toBe('flying');
  });

  it('hovers when something gets into the way', () => {
    const { ant, world } = flying();
    ant.release({ point: v(0, 0, 3), normal: v(0, 1, 0) });
    run(ant, 0.1);
    world.createCollider(RAPIER.ColliderDesc.cuboid(3, 3, 0.05).setTranslation(0, 3, 1.5));
    world.step();
    run(ant, 3);
    expect(ant.mode).toBe('flying');
    expect(body(ant).z).toBeLessThan(1.5);
  });

  it('refuses a spot behind a wall and one without footing', () => {
    const { ant } = flying();
    expect(ant.canJump(v(0, 0, 6), v(0, 1, 0))).toBe(false);
    expect(ant.canJump(v(0, 3, 0), v(0, 1, 0))).toBe(false);
  });

  it('is not disturbed by asking about other spots on the way', () => {
    const { ant } = flying();
    const point = v(0, 1.2, 4);
    const normal = v(0, 0, -1);
    ant.release({ point, normal });
    for (let t = 0; t < 8 && ant.mode === 'flying'; t += DT) {
      ant.update(DT);
      ant.canJump(v(-2, 0, -0.5), v(0, 1, 0));
    }
    run(ant, 0.6);
    expect(body(ant).distanceTo(point.clone().addScaledVector(normal, stanceHeight))).toBeLessThan(0.15);
    expect(upOf(ant).dot(normal)).toBeGreaterThan(0.9);
    for (const leg of ant.pose.legs) expect(leg.points.at(-1)!.distanceTo(leg.foot)).toBeLessThan(0.06);
  });

  it('keeps its spot when the origin shifts during the approach', () => {
    const { ant, world } = flying();
    ant.release({ point: v(1, 0, 2), normal: v(0, 1, 0) });
    run(ant, 0.1);
    world.forEachCollider((collider) => {
      const at = collider.translation();
      collider.setTranslation({ x: at.x - 10, y: at.y, z: at.z });
    });
    world.step();
    ant.shift(10, 0);
    arrive(ant);
    expect(ant.mode).toBe('attached');
    expect(body(ant).x).toBeCloseTo(-9, 0);
  });
});
