import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createCreature, TICK } from './creature';

const FLOOR_TOP = 0.5;

describe('standing creature', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, FLOOR_TOP, 20));
    world.step();
  });

  const create = (heading = 0) =>
    createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3(2, 0, -1), heading });

  it.each([0, 2])('plants every foot on the floor (heading %f)', (heading) => {
    for (const { points } of create(heading).pose.legs) {
      expect(points.at(-1)!.y).toBeCloseTo(FLOOR_TOP, 2);
    }
  });

  it('holds the body at stance height above the footholds', () => {
    expect(create().pose.bodyNodes[0]!.y).toBeCloseTo(FLOOR_TOP + WOLF_SPIDER.stanceHeight, 5);
  });

  it('builds a left and a right leg per pair', () => {
    expect(create().pose.legs).toHaveLength(WOLF_SPIDER.legs.length * 2);
  });

  it('rejects a rest angle outside its joint range', () => {
    const leg = WOLF_SPIDER.legs[0]!;
    const segment = leg.segments[0]!;
    const broken = {
      ...WOLF_SPIDER,
      legs: [{ ...leg, segments: [{ ...segment, joint: { ...segment.joint, rest: 90 } }] }],
    };
    expect(() => createCreature({ rapier: RAPIER, world, definition: broken })).toThrow(/rest angle/);
  });
});

describe('spawning below a ceiling', () => {
  it('stands on the ground at the wanted position, not on top of what hangs over it', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.1, 20).setTranslation(0, 1.4, 0));
    world.step();

    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3() });

    expect(creature.pose.bodyNodes[0]!.y).toBeCloseTo(WOLF_SPIDER.stanceHeight, 2);
  });
});

describe('what counts as ground', () => {
  it('walks and stands on what the host calls ground only', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0));
    // somebody standing where the creature is put down
    const bystander = world.createCollider(RAPIER.ColliderDesc.cuboid(2, 0.05, 2).setTranslation(0, 0.1, 0));
    world.step();

    const creature = createCreature({
      rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3(),
      isGround: (collider) => collider.handle !== bystander.handle,
    });
    for (let i = 0; i < 60; i++) creature.update(TICK);

    expect(creature.pose.bodyNodes[0]!.y).toBeCloseTo(WOLF_SPIDER.stanceHeight, 2);
    for (const { points } of creature.pose.legs) expect(points.at(-1)!.y).toBeCloseTo(0, 2);
  });
});

describe('a resting creature', () => {
  const rest = () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const floor = world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0));
    world.step();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3() });
    creature.setDebug(true);
    for (let i = 0; i < 360; i++) creature.update(TICK);
    return { world, floor, creature };
  };

  it('casts only a few rays', () => {
    const { creature } = rest();
    let rays = 0;
    for (let i = 0; i < 120; i++) {
      creature.update(TICK);
      rays += creature.perception.rays.length;
    }
    // fewer than three a tick
    expect(rays).toBeLessThan(360);
  });

  it('still notices that its ground is gone', () => {
    const { world, floor, creature } = rest();
    world.removeCollider(floor, false);
    world.step();
    for (let i = 0; i < 60; i++) creature.update(TICK);
    expect(creature.mode).toBe('airborne');
  });
});
