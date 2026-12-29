import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BANDED_CENTIPEDE } from '../shared/centipedes';
import { validateDefinition, type CreatureDefinition } from '../shared/creature-definition';
import { setBend, setBodyCount } from '../shared/creature-edit';
import { WOLF_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK, type Creature, type MoveInput } from './creature';

const SIDEWAYS: CreatureDefinition = { ...WOLF_SPIDER, movement: { ...WOLF_SPIDER.movement, travelAngle: 90 } };
/** seconds it takes at full speed to cover a way, so a slower preset is held to the same ground */
const secondsFor = (way: number): number => way / SIDEWAYS.movement.speed;

describe('sideways walking', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: SIDEWAYS, position: new Vector3(lane, 0, 0) });
  const run = (creature: Creature, input: MoveInput, seconds: number, each = () => {}) => {
    for (let time = 0; time < seconds; time += TICK) {
      creature.update(TICK, input);
      each();
    }
  };
  const forwardOf = (creature: Creature) => new Vector3(0, 0, 1).applyQuaternion(creature.pose.orientation);
  const upOf = (creature: Creature) => new Vector3(0, 1, 0).applyQuaternion(creature.pose.orientation);

  it('goes where the input points with its side ahead', () => {
    const creature = create();
    run(creature, { x: 0, z: 0.6 }, secondsFor(8.2));
    const at = creature.pose.bodyNodes[0]!;
    expect(at.z).toBeGreaterThan(4);
    expect(at.x).toBeCloseTo(-20, 0);
    expect(Math.abs(forwardOf(creature).z)).toBeLessThan(0.1);
  });

  it('walks back without turning around', () => {
    const creature = create();
    run(creature, { x: 0, z: 0.6 }, 1.5);
    const facing = forwardOf(creature);
    let least = 1;
    run(creature, { x: 0, z: -0.6 }, 1.5, () => (least = Math.min(least, forwardOf(creature).dot(facing))));
    expect(least).toBeGreaterThan(0.95);
  });

  it('keeps its feet where they are meant to be', () => {
    const creature = create();
    let slip = 0;
    run(creature, { x: 0, z: 1 }, 2, () => {
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    });
    expect(slip).toBeLessThan(0.05);
  });

  it('climbs the wall sideways, walks under the ceiling and rounds its edge', () => {
    const creature = create(LANES.ceiling);
    const seen = { wall: false, ceiling: false, top: false };
    run(creature, { x: 0, z: 0.8 }, secondsFor(27), () => {
      const up = upOf(creature);
      const { y } = creature.pose.bodyNodes[0]!;
      seen.wall ||= up.z < -0.9 && y > 1.5;
      seen.ceiling ||= up.y < -0.9 && y > 3;
      seen.top ||= up.y > 0.9 && y > 4.6;
    });
    expect(seen).toEqual({ wall: true, ceiling: true, top: true });
  });

  it('lands a jump facing sideways to its jump path', () => {
    const creature = create();
    run(creature, { x: 0, z: 0 }, 0.2);
    expect(creature.jump(new Vector3(-20, 0, 6), new Vector3(0, 1, 0))).toBe(true);
    run(creature, { x: 0, z: 0 }, 2);
    expect(creature.mode).toBe('attached');
    expect(Math.abs(forwardOf(creature).z)).toBeLessThan(0.2);
  });

  it('stays rigid when the panel sets a bend', () => {
    expect(validateDefinition(setBend(setBodyCount(SIDEWAYS, 3), 20))).toEqual([]);
  });

  it('is only for rigid bodies and angles up to sideways', () => {
    const bending = { ...BANDED_CENTIPEDE, movement: { ...BANDED_CENTIPEDE.movement, travelAngle: 90 } };
    expect(validateDefinition(bending)).toContain('movement: a travel angle needs a rigid body');
    const backward = { ...SIDEWAYS, movement: { ...SIDEWAYS.movement, travelAngle: 120 } };
    expect(validateDefinition(backward)).toContain('movement: travel angle must be within 0..90');
  });
});
