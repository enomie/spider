import RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BANDED_CENTIPEDE as SHIPPED_BANDED_CENTIPEDE, HOUSE_CENTIPEDE as SHIPPED_HOUSE_CENTIPEDE } from '../shared/centipedes';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { atModelSize } from '../shared/creature-scale';
import { createCreature, TICK, type Creature, type MoveInput } from './creature';

const BANDED_CENTIPEDE = atModelSize(SHIPPED_BANDED_CENTIPEDE);
const HOUSE_CENTIPEDE = atModelSize(SHIPPED_HOUSE_CENTIPEDE);

describe('centipede', () => {
  // what both share is run on the house centipede; the banded one only adds its longer, heavier body
  const definition = HOUSE_CENTIPEDE;
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  const create = (x: number, z = 0, of = definition) =>
    createCreature({ rapier: RAPIER, world, definition: of, position: new Vector3(x, 0, z) });

  /** worst spacing error, sharpest bend (degrees) and share of planted feet the legs miss */
  const run = (creature: Creature, seconds: number, input: (time: number) => MoveInput) => {
    let stretch = 0;
    let bend = 0;
    let planted = 0;
    let missed = 0;
    for (let time = 0; time < seconds; time += TICK) {
      creature.update(TICK, input(time));
      const { bodyNodes, bodyOrientations, legs } = creature.pose;
      for (let i = 1; i < bodyNodes.length; i++) {
        stretch = Math.max(stretch, Math.abs(bodyNodes[i]!.distanceTo(bodyNodes[i - 1]!) - definition.body[i]!.spacing));
        const ahead = new Vector3(0, 0, 1).applyQuaternion(bodyOrientations[i - 1]!);
        const own = new Vector3(0, 0, 1).applyQuaternion(bodyOrientations[i]!);
        bend = Math.max(bend, MathUtils.radToDeg(ahead.angleTo(own)));
      }
      for (const leg of legs) {
        if (leg.isSwinging) continue;
        planted++;
        if (leg.points.at(-1)!.distanceTo(leg.foot) > 0.05) missed++;
      }
    }
    return { stretch, bend, planted, missed: missed / planted };
  };

  const circles = (time: number): MoveInput => ({ x: Math.sin(time * 2), z: Math.cos(time * 2) });

  it('keeps node spacing and bend limits and puts its feet where they belong running in circles', () => {
    const creature = create(30);
    // feet are judged over the first three seconds, the body over four
    const early = run(creature, 3, circles);
    expect(early.missed).toBeLessThan(0.05);
    const later = run(creature, 1, (time) => circles(time + 3));
    expect(Math.max(early.stretch, later.stretch)).toBeLessThan(0.01);
    expect(Math.max(early.bend, later.bend)).toBeLessThan(definition.body[1]!.bend! + 1);
    expect(Math.max(early.bend, later.bend)).toBeGreaterThan(3);
  });

  it('runs straight and fast, the body trailing the head, its feet where they belong', () => {
    const creature = create(30);
    const ahead = () => ({ x: 0, z: 1 });
    const early = run(creature, 2, ahead);
    const nodes = creature.pose.bodyNodes;
    expect(nodes[0]!.z).toBeGreaterThan(definition.movement.speed * 1.8);
    expect(nodes.at(-1)!.z).toBeLessThan(nodes[0]!.z - 2);
    expect(nodes.at(-1)!.x).toBeCloseTo(nodes[0]!.x, 1);
    // on for a third second: the share of missed feet over the whole run
    const later = run(creature, 1, ahead);
    expect((early.missed * early.planted + later.missed * later.planted) / (early.planted + later.planted)).toBeLessThan(0.05);
  });

  it('takes the whole body up a wall', () => {
    const creature = create(LANES.ceiling, 5);
    let highest = 0;
    let tail = 0;
    for (let time = 0; time < 4; time += TICK) {
      creature.update(TICK, { x: 0, z: 0.75 });
      highest = Math.max(highest, creature.pose.bodyNodes[0]!.y);
      tail = Math.max(tail, creature.pose.bodyNodes.at(-1)!.y);
    }
    expect(highest).toBeGreaterThan(3);
    expect(tail).toBeGreaterThan(1);
  });

  it('takes the longer body of the banded centipede up a wall', () => {
    const creature = create(LANES.ceiling, 5, BANDED_CENTIPEDE);
    let tail = 0;
    for (let time = 0; time < 4; time += TICK) {
      creature.update(TICK, { x: 0, z: 0.75 });
      tail = Math.max(tail, creature.pose.bodyNodes.at(-1)!.y);
    }
    expect(tail).toBeGreaterThan(1);
  });

  it('jumps, lands and lines its body up again', () => {
    const creature = create(30);
    expect(creature.jump(new Vector3(30, 0, 2), new Vector3(0, 1, 0))).toBe(true);
    for (let time = 0; time < 2; time += TICK) creature.update(TICK);
    expect(creature.mode).toBe('attached');
    expect(creature.pose.bodyNodes[0]!.z).toBeCloseTo(2, 0);
    for (const node of creature.pose.bodyNodes) expect(node.y).toBeCloseTo(definition.stanceHeight, 1);
  });

  it.each(Object.entries(LANES))('keeps its head out of geometry (%s)', (_name, lane) => {
    const creature = create(lane);
    let clearance = Infinity;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 0.8 });
      const head = creature.pose.bodyNodes[0]!;
      const nearest = world.projectPoint(head, true)!;
      const point = new Vector3(nearest.point.x, nearest.point.y, nearest.point.z);
      clearance = Math.min(clearance, nearest.isInside ? -1 : head.distanceTo(point));
    }
    expect(clearance).toBeGreaterThan(definition.stanceHeight * 0.4);
  });
});
