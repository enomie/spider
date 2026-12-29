import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ANT_WORKER } from '../shared/ants';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature, TICK, type Creature } from './creature';

/** largest visible gap between a foot and where it is meant to be */
const SLIP = 0.05;
/** legs in the order of `pose.legs` (pair by pair, left then right) that step together */
const TRIPODS = [
  [0, 3, 4],
  [1, 2, 5],
];

describe('ant', () => {
  const preset = ANT_WORKER;
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  const create = (lane = 0) =>
    createCreature({ rapier: RAPIER, world, definition: preset, position: new Vector3(lane, 0, 0) });
  const tipsOf = ({ definition, pose }: Creature, tip: string) =>
    expandAppendages(definition).flatMap((chain, i) => (chain.definition.tip === tip ? [pose.appendages[i]!.points] : []));

  it('has mandibles ahead of the head and elbowed antennae', () => {
    const creature = create();
    const front = creature.pose.bodyNodes[0]!.z + preset.body[0]!.size[2] / 2;
    const mandibles = tipsOf(creature, 'mandible');
    expect(mandibles).toHaveLength(2);
    for (const points of mandibles) expect(points.at(-1)!.z).toBeGreaterThan(front);
    const antennae = tipsOf(creature, 'antenna');
    expect(antennae).toHaveLength(2);
    // the elbow after the first long segment is the highest point
    for (const points of antennae) expect(points[2]!.y).toBeGreaterThan(points.at(-1)!.y);
  });

  it('runs in two tripods with its feet where they are meant to be', () => {
    const creature = create(-20);
    let slip = 0;
    let mixed = 0;
    // at a walking pace: at top speed the hand-over between the tripods is shorter than a tick
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 0.3 });
      const swinging = creature.pose.legs.flatMap((leg, i) => (leg.isSwinging ? [i] : []));
      if (!TRIPODS.some((tripod) => swinging.every((i) => tripod.includes(i)))) mixed++;
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    const body = creature.pose.bodyNodes[0]!;
    expect(body.z).toBeGreaterThan(preset.movement.speed * 0.6);
    expect(body.y).toBeCloseTo(preset.stanceHeight, 1);
    expect(mixed).toBe(0);
    expect(slip).toBeLessThan(SLIP);
  });
});
