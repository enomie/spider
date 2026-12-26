import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { BANDED_CENTIPEDE, HOUSE_CENTIPEDE } from '../shared/centipedes';
import { HARVESTMAN, SCORPION, WOLF_SPIDER, ZEBRA_SPIDER } from '../shared/presets';
import { expandAppendages } from './appendage';
import { createCreature, TICK, type Creature } from './creature';

const ARACHNIDS = [WOLF_SPIDER, ZEBRA_SPIDER, HARVESTMAN, SCORPION];

describe('face', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
    world.step();
  });

  const tipsOf = ({ definition, pose }: Creature, tip: string) =>
    expandAppendages(definition).flatMap((chain, i) =>
      chain.definition.tip === tip ? [pose.appendages[i]!.points.at(-1)!.clone()] : [],
    );

  it.each(ARACHNIDS.map((preset) => [preset.id, preset] as const))('gives %s eyes, chelicerae and palps', (_id, preset) => {
    expect(validateDefinition(preset)).toEqual([]);
    expect(preset.eyes!.length).toBeGreaterThan(0);
    const creature = createCreature({ rapier: RAPIER, world, definition: preset });
    const head = creature.pose.bodyNodes[0]!;
    const palps = [...tipsOf(creature, 'palp'), ...tipsOf(creature, 'pincer')];
    const fangs = tipsOf(creature, 'fang');
    expect(palps).toHaveLength(2);
    expect(fangs).toHaveLength(2);
    for (const point of [...palps, ...fangs]) expect(point.z).toBeGreaterThan(head.z + preset.body[0]!.size[2] / 2 - 0.05);
  });

  it.each([HOUSE_CENTIPEDE, BANDED_CENTIPEDE].map((preset) => [preset.id, preset] as const))(
    'gives %s antennae and forcipules',
    (_id, preset) => {
      expect(validateDefinition(preset)).toEqual([]);
      const creature = createCreature({ rapier: RAPIER, world, definition: preset });
      const head = creature.pose.bodyNodes[0]!;
      const front = head.z + preset.body[0]!.size[2] / 2;
      const antennae = tipsOf(creature, 'antenna');
      expect(antennae).toHaveLength(2);
      for (const point of antennae) expect(point.z).toBeGreaterThan(front + 0.3);
      const [left, right] = tipsOf(creature, 'forcipule');
      expect(left!.z).toBeGreaterThan(front);
      // the claws curve in toward each other
      expect(left!.x - right!.x).toBeLessThan(preset.body[0]!.size[0]);
    },
  );

  it('raises the palps and spreads the chelicerae while charging', () => {
    const measure = (isCharging: boolean) => {
      const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
      if (isCharging) creature.charge();
      for (let time = 0; time < 1.5; time += TICK) creature.update(TICK);
      const [left, right] = tipsOf(creature, 'fang');
      const head = creature.pose.bodyNodes[0]!;
      return { gap: left!.x - right!.x, palpHeight: tipsOf(creature, 'palp')[0]!.y - head.y };
    };
    const calm = measure(false);
    const threatening = measure(true);
    expect(threatening.gap).toBeGreaterThan(calm.gap + 0.02);
    expect(threatening.palpHeight).toBeGreaterThan(calm.palpHeight + 0.05);
  });
});
