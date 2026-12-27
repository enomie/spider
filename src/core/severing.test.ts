import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createCreature, type Creature } from './creature';

const FULL = WOLF_SPIDER.legs[0]!.segments.length;
const DOWN = new Vector3(0, -1, 0);

/** a shot from straight above onto the middle of a segment */
const shootAt = (creature: Creature, leg: number, segment: number) => {
  const { points } = creature.pose.legs[leg]!;
  const middle = points[segment]!.clone().lerp(points[segment + 1]!, 0.5);
  return creature.hit(middle.clone().setY(middle.y + 10), DOWN);
};

describe('severing legs', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200));
    world.step();
  });
  const create = () => createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });

  it('starts with every segment', () => {
    expect(create().pose.legs.every((leg) => leg.segmentCount === leg.points.length - 1)).toBe(true);
  });

  it('names the leg and segment a shot meets', () => {
    expect(shootAt(create(), 0, 2)).toMatchObject({ leg: 0, segment: 2 });
  });

  it('misses beside the creature', () => {
    expect(create().hit(new Vector3(50, 10, 50), DOWN)).toBeNull();
  });

  it('takes off the hit segment and everything beyond it', () => {
    const creature = create();
    const piece = creature.sever(0, 2)!;
    expect(creature.pose.legs[0]!.segmentCount).toBe(2);
    expect(creature.pose.legs[1]!.segmentCount).toBe(WOLF_SPIDER.legs[0]!.segments.length);
    expect(piece.points).toHaveLength(FULL - 2 + 1);
    expect(piece).toMatchObject({ leg: 0, from: 2, to: FULL });
  });

  it('shortens a stump again, but never grows it', () => {
    const creature = create();
    creature.sever(0, 2);
    expect(creature.sever(0, 3)).toBeNull();
    expect(creature.sever(0, 1)).toMatchObject({ from: 1, to: 2 });
  });

  it('no longer hits what is gone', () => {
    const creature = create();
    const { points } = creature.pose.legs[0]!;
    const middle = points[FULL - 1]!.clone().lerp(points[FULL]!, 0.5);
    creature.sever(0, FULL - 1);
    expect(creature.hit(middle.setY(10), DOWN)).toBeNull();
  });

  it('walks on, and stays severed, until healed', () => {
    const creature = create();
    creature.sever(0, 1);
    const before = creature.pose.bodyNodes[0]!.clone();
    for (let i = 0; i < 60; i++) creature.update(1 / 60, { x: 0, z: 1 });
    expect(creature.pose.bodyNodes[0]!.distanceTo(before)).toBeGreaterThan(0.5);
    expect(creature.pose.legs[0]!.segmentCount).toBe(1);
    creature.heal();
    expect(creature.pose.legs[0]!.segmentCount).toBe(FULL);
  });
});
