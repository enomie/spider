import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { atModelSize, LIVING_SCALE, scaleCreature } from '../shared/creature-scale';
import { SCIFI_WARRIOR as SHIPPED_WARRIOR } from '../shared/scifi-bugs';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature, TICK } from './creature';

/** at the size of the living creatures */
const SCIFI_WARRIOR = scaleCreature(atModelSize(SHIPPED_WARRIOR), LIVING_SCALE);
const SCALE = SCIFI_WARRIOR.scale!;

describe('scifi warrior', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  const create = (lane = -20) =>
    createCreature({ rapier: RAPIER, world, definition: SCIFI_WARRIOR, position: new Vector3(lane, 0, 0) });
  const bladeTips = (creature: ReturnType<typeof create>) =>
    expandAppendages(SCIFI_WARRIOR).flatMap((chain, i) =>
      chain.definition.tip === 'blade' ? [creature.pose.appendages[i]!.points.at(-1)!] : [],
    );

  it('holds its two blade arms above its head', () => {
    const creature = create();
    creature.update(TICK);
    expect(bladeTips(creature)).toHaveLength(2);
    for (const tip of bladeTips(creature)) expect(tip.y).toBeGreaterThan(creature.pose.bodyNodes[0]!.y);
  });

  it('raises its blades at something close', () => {
    const height = (toward: Vector3 | null) => {
      const creature = create();
      creature.look(toward);
      for (let time = 0; time < 2; time += TICK) creature.update(TICK);
      return bladeTips(creature).reduce((sum, tip) => sum + tip.y, 0) / 2;
    };
    expect(height(new Vector3(-20, 0, 0.9 * SCALE))).toBeGreaterThan(height(null) + 0.1 * SCALE);
  });
});
