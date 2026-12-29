import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER as SHIPPED_WOLF_SPIDER, ZEBRA_SPIDER as SHIPPED_ZEBRA_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { atModelSize } from '../shared/creature-scale';
import { createCreature, TICK, type Creature } from './creature';

const WOLF_SPIDER = atModelSize(SHIPPED_WOLF_SPIDER);
const ZEBRA_SPIDER = atModelSize(SHIPPED_ZEBRA_SPIDER);

const { stanceHeight } = WOLF_SPIDER;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

describe('jumping and falling', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  const create = (x: number, z: number, y = 0) =>
    createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: v(x, y, z) });
  const body = (creature: Creature) => creature.pose.bodyNodes[0]!;
  const upOf = (creature: Creature) => v(0, 1, 0).applyQuaternion(creature.pose.orientation);

  /** updates until the creature is attached again and returns the closest it got to any surface */
  const fly = (creature: Creature) => {
    let clearance = Infinity;
    for (let time = 0; time < 5; time += TICK) {
      creature.update(TICK);
      const nearest = world.projectPoint(body(creature), true)!;
      const point = v(nearest.point.x, nearest.point.y, nearest.point.z);
      clearance = Math.min(clearance, nearest.isInside ? -1 : body(creature).distanceTo(point));
      if (creature.mode === 'attached') break;
    }
    // let the landing be absorbed
    for (let i = 0; i < 4; i++) creature.update(0.1);
    return clearance;
  };

  it.each([
    ['far across the floor', [3, -10], v(3, 0, 0), v(0, 1, 0)],
    ['onto a platform', [LANES.gap, 0], v(LANES.gap, 1, 6), v(0, 1, 0)],
    ['onto a wall', [LANES.ceiling, 0], v(LANES.ceiling, 2, 9), v(0, 0, -1)],
    ['onto a ceiling', [LANES.ceiling, 0], v(LANES.ceiling, 4, 6), v(0, -1, 0)],
  ] as const)('jumps %s and lands on its feet', (_name, [x, z], point, normal) => {
    const creature = create(x, z);
    expect(creature.jump(point, normal)).toBe(true);
    expect(creature.mode).toBe('airborne');
    expect(fly(creature)).toBeGreaterThan(0.1);
    expect(creature.mode).toBe('attached');
    expect(body(creature).distanceTo(point.clone().addScaledVector(normal, stanceHeight))).toBeLessThan(0.1);
    expect(upOf(creature).dot(normal)).toBeGreaterThan(0.95);
    for (const leg of creature.pose.legs) expect(leg.points.at(-1)!.distanceTo(leg.foot)).toBeLessThan(0.05);
  });

  it('keeps running the way it jumped after landing on a wall', () => {
    const creature = create(LANES.ceiling, 0);
    creature.jump(v(LANES.ceiling, 2, 9), v(0, 0, -1));
    fly(creature);
    const height = body(creature).y;
    // long enough at its own speed to climb well past half a unit
    for (let time = 0; time < 0.84 / WOLF_SPIDER.movement.speed; time += TICK) creature.update(TICK, { x: 0, z: 1 });
    expect(body(creature).y).toBeGreaterThan(height + 0.5);
  });

  it('refuses a target out of range and a path through a wall', () => {
    expect(create(30, 0).jump(v(30, 0, 60), v(0, 1, 0))).toBe(false);
    expect(create(LANES.ceiling, 0).canJump(v(LANES.ceiling, 0, 12), v(0, 1, 0))).toBe(false);
  });

  /** holds the charge for `seconds` of simulated time */
  const charge = (creature: Creature, seconds: number) => {
    creature.charge();
    for (let time = 0; time < seconds; time += TICK) creature.update(TICK);
  };

  it('builds power the longer it charges, crouching with its feet planted', () => {
    const creature = create(30, 0);
    const feet = creature.pose.legs.map((leg) => leg.foot.clone());
    charge(creature, 0.2);
    const early = { power: creature.power, height: body(creature).y };
    charge(creature, 1.5);
    expect(creature.power).toBe(1);
    expect(early.power).toBeGreaterThan(0);
    expect(early.power).toBeLessThan(1);
    expect(body(creature).y).toBeLessThan(early.height);
    expect(early.height).toBeLessThan(stanceHeight);
    creature.pose.legs.forEach((leg, i) => {
      expect(leg.foot.distanceTo(feet[i]!)).toBeLessThan(1e-6);
      expect(leg.points.at(-1)!.distanceTo(leg.foot)).toBeLessThan(0.05);
    });
  });

  it('leaps farther with more power and only on release', () => {
    const leap = (seconds: number) => {
      const creature = create(30, 0);
      charge(creature, seconds);
      expect(creature.mode).toBe('attached');
      creature.release();
      expect(creature.mode).toBe('airborne');
      fly(creature);
      expect(upOf(creature).y).toBeGreaterThan(0.95);
      return body(creature).z;
    };
    expect(leap(1)).toBeGreaterThan(leap(0.05) + 2);
  });

  it('reaches a far target only with enough power', () => {
    const target = { point: v(30, 0, 10), normal: v(0, 1, 0) };
    const jumpAfter = (seconds: number) => {
      const creature = create(30, 0);
      charge(creature, seconds);
      creature.release(target);
      fly(creature);
      return body(creature).z;
    };
    expect(jumpAfter(1)).toBeCloseTo(10, 0);
    expect(jumpAfter(0.05)).toBeLessThan(8);
  });

  it('lets the zebra spider jump about twenty of its body lengths', () => {
    const [head, abdomen] = ZEBRA_SPIDER.body;
    const bodyLength = head!.size[2] / 2 + abdomen!.spacing + abdomen!.size[2] / 2;
    const creature = createCreature({ rapier: RAPIER, world, definition: ZEBRA_SPIDER, position: v(30, 0, 0) });
    const target = v(30, 0, 19 * bodyLength);
    expect(creature.jump(target, v(0, 1, 0))).toBe(true);
    fly(creature);
    expect(body(creature).z).toBeCloseTo(target.z, 0);
    for (const leg of creature.pose.legs) expect(leg.points.at(-1)!.distanceTo(leg.foot)).toBeLessThan(0.05);
  });

  it('cannot jump again while in the air', () => {
    const creature = create(30, 0);
    creature.jump(v(30, 0, 5), v(0, 1, 0));
    expect(creature.jump(v(30, 0, -5), v(0, 1, 0))).toBe(false);
  });

  it('lets go of a ceiling, falls and lands upright on the floor', () => {
    const creature = create(LANES.ceiling, 0);
    creature.jump(v(LANES.ceiling, 4, 6), v(0, -1, 0));
    fly(creature);
    creature.letGo();
    expect(fly(creature)).toBeGreaterThan(0.1);
    expect(creature.mode).toBe('attached');
    expect(body(creature).y).toBeCloseTo(stanceHeight, 1);
    expect(upOf(creature).y).toBeGreaterThan(0.95);
  });

  it('falls when there is nothing to hold and never goes through the floor', () => {
    const creature = create(30, 0, 40);
    creature.update(TICK);
    expect(creature.mode).toBe('airborne');
    expect(fly(creature)).toBeGreaterThan(0.1);
    expect(body(creature).y).toBeCloseTo(stanceHeight, 1);
  });

  const ahead = { x: 0, z: 1 };
  /** runs forward while charging for `seconds` */
  const runCharged = (creature: Creature, seconds: number, toward?: Vector3) => {
    for (let time = 0; time < seconds; time += TICK) {
      creature.charge(toward);
      creature.update(TICK, ahead);
    }
  };

  it('keeps walking while charging, crouched and facing where it walks', () => {
    const creature = create(30, -40);
    runCharged(creature, 1, v(60, 0, -40));
    expect(body(creature).z).toBeGreaterThan(-40 + 0.8 * WOLF_SPIDER.movement.speed);
    expect(creature.power).toBe(1);
    expect(body(creature).y).toBeLessThan(stanceHeight * 0.8);
    expect(v(0, 0, 1).applyQuaternion(creature.pose.orientation).z).toBeGreaterThan(0.9);
    expect(creature.pose.legs.some((leg) => leg.isSwinging)).toBe(true);
  });

  it('leaps farther with a run-up', () => {
    const leap = (isRunning: boolean) => {
      const creature = create(30, -40);
      if (isRunning) runCharged(creature, 1);
      else charge(creature, 1);
      const from = body(creature).z;
      creature.release();
      fly(creature);
      return body(creature).z - from;
    };
    expect(leap(true)).toBeGreaterThan(leap(false) + 2);
  });
});
