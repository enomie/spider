import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { SCIFI_MANTIS } from '../shared/scifi-bugs';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature, TICK } from './creature';

const SCALE = SCIFI_MANTIS.scale!;

describe('scifi mantis', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: SCIFI_MANTIS, position: new Vector3(lane, 0, 0) });
  const bladeTips = (creature: ReturnType<typeof create>) =>
    expandAppendages(SCIFI_MANTIS).flatMap((chain, i) =>
      chain.definition.tip === 'blade' ? [creature.pose.appendages[i]!.points.at(-1)!] : [],
    );

  it('holds its catching arms folded, off the ground, under a raised head', () => {
    const creature = create();
    creature.update(TICK);
    expect(bladeTips(creature)).toHaveLength(2);
    const [head, , bearer] = creature.pose.bodyNodes;
    expect(head!.y).toBeGreaterThan(bearer!.y + 0.3 * SCALE);
    // folded: the points stay off the ground
    for (const tip of bladeTips(creature)) expect(tip.y).toBeGreaterThan(0.1 * SCALE);
  });

  it('raises its arms at something close', () => {
    const height = (toward: Vector3 | null) => {
      const creature = create();
      creature.look(toward);
      for (let time = 0; time < 2; time += TICK) creature.update(TICK);
      return bladeTips(creature).reduce((sum, tip) => sum + tip.y, 0) / 2;
    };
    expect(height(new Vector3(-20, 0, 0.7 * SCALE))).toBeGreaterThan(height(null) + 0.1 * SCALE);
  });
});
