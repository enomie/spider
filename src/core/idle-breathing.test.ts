import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK } from './creature';

let world: RAPIER.World;

beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

describe.each(PRESETS.map((preset) => [preset.id, preset] as const))('%s standing', (_id, definition) => {
  it('breathes', () => {
    const creature = createCreature({ rapier: RAPIER, world, definition, position: new Vector3(), heading: 0 });
    for (let time = 0; time < 3; time += TICK) creature.update(TICK);
    const heights = definition.body.map((): number[] => []);
    for (let time = 0; time < 4; time += TICK) {
      creature.update(TICK);
      creature.pose.bodyNodes.forEach((node, i) => heights[i]!.push(node.y));
    }
    const ranges = heights.map((each) => Math.max(...each) - Math.min(...each));
    expect(Math.max(...ranges)).toBeGreaterThan(definition.body.at(-1)!.size[1] * 0.02);
  });
});
