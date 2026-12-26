import RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BANDED_CENTIPEDE as SHIPPED_BANDED_CENTIPEDE, HOUSE_CENTIPEDE as SHIPPED_HOUSE_CENTIPEDE } from '../shared/centipedes';
import type { CreatureDefinition } from '../shared/creature-definition';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { atModelSize } from '../shared/creature-scale';
import { createCreature, TICK, type Creature, type MoveInput } from './creature';

const BANDED_CENTIPEDE = atModelSize(SHIPPED_BANDED_CENTIPEDE);
const HOUSE_CENTIPEDE = atModelSize(SHIPPED_HOUSE_CENTIPEDE);

describe.each([HOUSE_CENTIPEDE, BANDED_CENTIPEDE])('centipede $id', (definition: CreatureDefinition) => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  const create = (x: number, z = 0) =>
    createCreature({ rapier: RAPIER, world, definition, position: new Vector3(x, 0, z) });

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
    return { stretch, bend, missed: missed / planted };
  };

  const circles = (time: number): MoveInput => ({ x: Math.sin(time * 2), z: Math.cos(time * 2) });

  it('keeps node spacing and bend limits while turning', () => {
    const { stretch, bend } = run(create(30), 4, circles);
    expect(stretch).toBeLessThan(0.01);
    expect(bend).toBeLessThan(definition.body[1]!.bend! + 1);
    expect(bend).toBeGreaterThan(3);
  });

  it.each([
    ['straight', () => ({ x: 0, z: 1 })],
    ['in circles', circles],
  ])('puts its feet where they belong running %s', (_name, input) => {
    expect(run(create(30), 3, input).missed).toBeLessThan(0.05);
  });

  it('runs fast with the body trailing the head', () => {
    const creature = create(30);
    run(creature, 2, () => ({ x: 0, z: 1 }));
    const nodes = creature.pose.bodyNodes;
    expect(nodes[0]!.z).toBeGreaterThan(definition.movement.speed * 1.8);
    expect(nodes.at(-1)!.z).toBeLessThan(nodes[0]!.z - 2);
    expect(nodes.at(-1)!.x).toBeCloseTo(nodes[0]!.x, 1);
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
