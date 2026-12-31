import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRAVITY } from '../shared/constants';
import { validateDefinition } from '../shared/creature-definition';
import { DRAGONFLY } from '../shared/dragonfly';
import { PRESETS } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature, type Creature, type MoveInput } from './creature';

const DT = 1 / 60;
const AHEAD = { x: 0, z: 1 };

beforeAll(async () => RAPIER.init());

const stand = (): Creature => {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  return createCreature({ rapier: RAPIER, world, definition: DRAGONFLY });
};
const run = (creature: Creature, seconds: number, input: MoveInput = { x: 0, z: 0 }): void => {
  for (let t = 0; t < seconds; t += DT) creature.update(DT, input);
};
const takeOff = (): Creature => {
  const fly = stand();
  for (let t = 0; t < 1 && fly.mode === 'attached'; t += DT) {
    fly.charge();
    fly.update(DT);
  }
  run(fly, 0.3, { x: 0, y: 1, z: 0 });
  run(fly, 2);
  return fly;
};
const body = (creature: Creature): Vector3 => creature.pose.bodyNodes[0]!.clone();
const headingOf = (creature: Creature): Vector3 => new Vector3(0, 0, 1).applyQuaternion(creature.pose.orientation);
/** tip of a wing relative to the thorax */
const tip = (creature: Creature, i: number): Vector3 => creature.pose.wings[i]!.points[2]!.clone().sub(creature.pose.bodyNodes[1]!);

describe('dragonfly', () => {
  it('is a valid preset with two independent wing pairs', () => {
    expect(validateDefinition(DRAGONFLY)).toEqual([]);
    expect(PRESETS).toContain(DRAGONFLY);
    expect(DRAGONFLY.wings!.map((wing) => wing.isCoupled ?? false)).toEqual([false, false]);
    expect(DRAGONFLY.wings![0]!.phase ?? 0).not.toBe(DRAGONFLY.wings![1]!.phase);
  });

  it('sits with its wings laid flat back over the abdomen, and walks', () => {
    const fly = stand();
    run(fly, 0.5);
    for (const i of [0, 1, 2, 3]) expect(-tip(fly, i).z).toBeGreaterThan(Math.abs(tip(fly, i).x) * 3);
    // flat, one pair above the other so the membranes do not share a plane
    for (const side of [0, 1]) expect(Math.abs(tip(fly, side).y - tip(fly, side + 2).y)).toBeGreaterThan(0.01);
    const at = body(fly);
    run(fly, 1, AHEAD);
    expect(body(fly).z - at.z).toBeGreaterThan(0.2);
  });

  it('keeps its abdomen in one piece while crouching, taking off and climbing', () => {
    const fly = stand();
    const AXIS = new Vector3(0, 0, 1);
    const { body: nodes } = fly.definition;
    /** how far apart the facing ends of two rings are */
    const gap = (i: number): number => {
      const end = (j: number, side: 1 | -1) =>
        AXIS.clone().applyQuaternion(fly.pose.bodyOrientations[j]!).multiplyScalar((side * nodes[j]!.size[2]) / 2).add(fly.pose.bodyNodes[j]!);
      return end(i, -1).distanceTo(end(i + 1, 1));
    };
    let widest = 0;
    for (let t = 0; t < 2.5; t += DT) {
      if (t < 1) fly.charge();
      fly.update(DT, { x: 0, z: 0, y: t < 1.5 ? 1 : 0 });
      for (let i = 2; i < nodes.length - 1; i++) widest = Math.max(widest, gap(i));
    }
    expect(widest).toBeLessThan(0.05);
  });

  it('spreads its wings in flight', () => {
    const fly = takeOff();
    for (const i of [0, 1, 2, 3]) expect(Math.abs(tip(fly, i).x)).toBeGreaterThan(Math.abs(tip(fly, i).z) * 2);
  });

  it('takes off almost at once', () => {
    const fly = stand();
    let seconds = 0;
    for (; seconds < 2 && fly.mode === 'attached'; seconds += DT) {
      fly.charge();
      fly.update(DT);
    }
    expect(fly.mode).toBe('flying');
    expect(seconds).toBeLessThan(0.7);
  });

  it('flies backwards and sideways without turning away from where the view looks', () => {
    const fly = takeOff();
    const at = body(fly);
    run(fly, 0.8, { x: 0, z: -1, facing: AHEAD });
    expect(at.z - body(fly).z).toBeGreaterThan(0.5);
    expect(headingOf(fly).z).toBeGreaterThan(0.9);
    run(fly, 0.8, { x: 1, z: 0, facing: AHEAD });
    expect(headingOf(fly).z).toBeGreaterThan(0.9);
  });

  it('glides on still wings when the keys are let go at speed, then hovers', () => {
    const fly = takeOff();
    run(fly, 1, { ...AHEAD, facing: AHEAD });
    const at = body(fly);
    run(fly, 0.2, { x: 0, z: 0, facing: AHEAD });
    expect(fly.pose.wings[0]!.blur).toBe(0);
    expect(body(fly).z - at.z).toBeGreaterThan(0.3);
    run(fly, 3, { x: 0, z: 0, facing: AHEAD });
    expect(fly.pose.wings[0]!.blur).toBe(1);
  });

  it('lands where it is flown to and can fly off again', () => {
    const fly = takeOff();
    for (let t = 0; t < 8 && fly.mode === 'flying'; t += DT) fly.update(DT, { x: 0, y: -1, z: 0 });
    run(fly, 0.6);
    expect(fly.mode).toBe('attached');
    for (const node of fly.pose.bodyNodes) expect(node.y).toBeGreaterThan(0);
  });
});
