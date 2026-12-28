import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { nodeThicknesses, TIP_LENGTH } from '../shared/creature-definition';
import { PRESETS } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature } from './creature';
import { createCreatureRagdoll } from './creature-ragdoll';

beforeAll(() => RAPIER.init());

const WEAPONS = ['pincer', 'stinger', 'blade'];
const armed = PRESETS.filter((definition) => expandAppendages(definition).some((chain) => WEAPONS.includes(chain.definition.tip)));

describe.each(armed.map((definition) => [definition.id, definition] as const))('%s ragdoll', (_, definition) => {
  it('has a collider along each large tip', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    const creature = createCreature({ rapier: RAPIER, world, definition });
    createCreatureRagdoll({ rapier: RAPIER, world, definition, pose: creature.pose });

    expandAppendages(definition).forEach(({ definition: appendage, segments }, i) => {
      if (!WEAPONS.includes(appendage.tip)) return;
      const points = creature.pose.appendages[i]!.points;
      const end = points.at(-1)!;
      const length = segments.at(-1)!.thickness * (appendage.fingers?.length ?? TIP_LENGTH[appendage.tip as keyof typeof TIP_LENGTH]);
      // well beyond the end of the arm, where only the tip is
      const beyond = end.clone().sub(points.at(-2)!).setLength(length * 0.7).add(end);
      expect(length).toBeGreaterThan(nodeThicknesses({ ...appendage, segments }).at(-1)!);
      let isCovered = false;
      world.forEachCollider((collider) => {
        isCovered ||= collider.containsPoint(beyond);
      });
      expect(isCovered).toBe(true);
    });
  });
});
