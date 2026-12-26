import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS, WOLF_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK, type Creature, type MoveInput } from './creature';

const walk: MoveInput = { x: 0, z: 1 };
const sprint: MoveInput = { x: 0, z: 1, isSprinting: true };

describe('sprint', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });
  const create = (x: number, z: number) =>
    createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3(x, 0, z) });
  const run = (creature: Creature, seconds: number, input: MoveInput) => {
    for (let time = 0; time < seconds; time += TICK) creature.update(TICK, input);
    return creature.pose.bodyNodes[0]!.z;
  };

  it('is faster than walking in every preset', () => {
    for (const { movement, gait } of PRESETS) {
      expect(movement.sprintSpeed).toBeGreaterThan(movement.speed);
      expect(movement.sprintJumpSpeed).toBeGreaterThan(movement.jumpSpeed);
      expect(gait.sprintStride).toBeGreaterThan(gait.maxStride);
      expect(gait.sprintStepHeight).toBeGreaterThan(gait.stepHeight);
    }
  });

  it('runs at sprint speed and returns to walking speed', () => {
    const creature = create(30, -100);
    const distance = (input: MoveInput) => {
      const from = run(creature, 0.5, input);
      return run(creature, 1, input) - from;
    };
    expect(distance(walk)).toBeCloseTo(WOLF_SPIDER.movement.speed, 0);
    expect(distance(sprint)).toBeCloseTo(WOLF_SPIDER.movement.sprintSpeed, 0);
    expect(distance(walk)).toBeCloseTo(WOLF_SPIDER.movement.speed, 0);
  });

  it('jumps farther', () => {
    const leap = (input: MoveInput) => {
      const creature = create(30, -60);
      creature.update(TICK, { ...input, z: 0 });
      creature.charge();
      run(creature, 1, { ...input, z: 0 });
      creature.release();
      return run(creature, 3, { ...input, z: 0 });
    };
    expect(leap(sprint)).toBeGreaterThan(leap(walk) + 2);
  });

  it('never goes through geometry at full sprint', () => {
    for (const x of Object.values(LANES)) {
      const creature = create(x, 0);
      for (let time = 0; time < 2.5; time += TICK) {
        creature.update(TICK, sprint);
        const nearest = world.projectPoint(creature.pose.bodyNodes[0]!, true)!;
        expect({ x, isInside: nearest.isInside }).toEqual({ x, isInside: false });
      }
    }
  });
});
