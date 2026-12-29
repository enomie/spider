import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCreature, TICK } from '../core/creature';
import { SAMPLE_PRESETS } from '../core/sample-presets';
import { WOLF_SPIDER } from '../shared/presets';
import { PhysicsTiles } from './suspension/physics/terrainColliders';
import { shiftColliders, useTerrain } from './terrain';

describe('on the terrain', () => {
  let height: (x: number, z: number) => number;
  beforeAll(async () => {
    await RAPIER.init();
    height = useTerrain();
  });

  const setUp = (definition = WOLF_SPIDER, x = 0, z = 0) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const tiles = new PhysicsTiles(RAPIER, world);
    tiles.update(x, z);
    world.step();
    const position = new Vector3(x, height(x, z), z);
    const creature = createCreature({ rapier: RAPIER, world, definition, position });
    /** runs forward and returns the lowest and highest distance of the head above the ground */
    const run = (seconds: number) => {
      let lowest = Infinity;
      let highest = -Infinity;
      for (let time = 0; time < seconds; time += TICK) {
        const head = creature.pose.bodyNodes[0]!;
        tiles.update(head.x, head.z);
        world.step();
        creature.update(TICK, { x: 0, z: 1 });
        const above = head.y - height(head.x, head.z);
        lowest = Math.min(lowest, above);
        highest = Math.max(highest, above);
      }
      return { lowest, highest };
    };
    return { world, creature, run };
  };

  // across the spawn area, and into the steep test hill at the back
  it.each(SAMPLE_PRESETS.map((p) => [p.id, p] as const))('%s runs across it without sinking in or flying off', (_id, preset) => {
    const { creature, run } = setUp(preset, 87, 130);
    // a giant takes longer to get going
    const { lowest, highest } = run(8 * Math.max(1, Math.sqrt(preset.scale!) / 2));
    expect(creature.pose.bodyNodes[0]!.z).toBeGreaterThan(130 + 20 * Math.sqrt(preset.scale!));
    expect(lowest).toBeGreaterThan(preset.stanceHeight * 0.4);
    expect(highest).toBeLessThan(preset.stanceHeight * 3);
    expect(creature.mode).toBe('attached');
  });

  it('runs on unchanged when the origin shifts', () => {
    const { world, creature, run } = setUp();
    run(0.5);
    const head = creature.pose.bodyNodes[0]!;
    const before = head.clone();
    const feet = creature.pose.legs.map((leg) => leg.foot.clone().sub(head));
    creature.shift(64, -128);
    expect(head.x).toBeCloseTo(before.x - 64, 6);
    expect(head.z).toBeCloseTo(before.z + 128, 6);
    creature.pose.legs.forEach((leg, i) => expect(leg.foot.clone().sub(head).distanceTo(feet[i]!)).toBeLessThan(1e-6));
    shiftColliders(world, 64, -128);
    expect(world.bodies.len()).toBeGreaterThan(0);
  });
});
