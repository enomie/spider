import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { HARVESTMAN, PRESETS } from '../shared/presets';
import { createCreature, TICK, type Creature } from './creature';

/** largest visible gap between a foot and where it is meant to be */
const SLIP = 0.05;

describe('harvestman', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
    world.step();
  });

  const create = () => createCreature({ rapier: RAPIER, world, definition: HARVESTMAN });
  const worstSlip = (creature: Creature) =>
    Math.max(...creature.pose.legs.map((leg) => leg.points.at(-1)!.distanceTo(leg.foot)));

  it('is a buildable preset with eight legs, the second pair longest', () => {
    expect(PRESETS).toContain(HARVESTMAN);
    expect(validateDefinition(HARVESTMAN)).toEqual([]);
    const lengths = HARVESTMAN.legs.map((pair) => pair.segments.reduce((sum, s) => sum + s.length, 0));
    expect(lengths).toHaveLength(4);
    expect(Math.max(...lengths)).toBe(lengths[1]);
  });

  it('stands with its knees high above the low body', () => {
    const creature = create();
    creature.update(TICK);
    const body = creature.pose.bodyNodes[0]!;
    for (const leg of creature.pose.legs) {
      const knee = Math.max(...leg.points.map((point) => point.y));
      expect(knee).toBeGreaterThan(body.y + 0.3);
      expect(leg.foot.y).toBeCloseTo(0, 1);
    }
    expect(worstSlip(creature)).toBeLessThan(SLIP);
  });

  it('walks with its feet where they are meant to be', () => {
    const creature = create();
    let slip = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 1 });
      slip = Math.max(slip, worstSlip(creature));
    }
    const body = creature.pose.bodyNodes[0]!;
    expect(body.z).toBeGreaterThan(HARVESTMAN.movement.speed * 2);
    expect(body.y).toBeCloseTo(HARVESTMAN.stanceHeight, 1);
    expect(slip).toBeLessThan(SLIP);
  });
});
