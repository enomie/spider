import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { setBodyCount } from '../shared/creature-edit';
import { PRESETS, SCORPION } from '../shared/presets';
import { createCreature, TICK } from './creature';

describe('scorpion', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
    world.step();
  });

  const create = () => createCreature({ rapier: RAPIER, world, definition: SCORPION });
  /** left pincer, right pincer, tail, then the chelicerae */
  const tipsOf = (creature: ReturnType<typeof create>) => creature.pose.appendages.map(({ points }) => points.at(-1)!);

  it('is a buildable preset with eight legs, two pincers and a tail', () => {
    expect(PRESETS).toContain(SCORPION);
    expect(validateDefinition(SCORPION)).toEqual([]);
    expect(SCORPION.legs).toHaveLength(4);
    expect(create().pose.appendages).toHaveLength(5);
  });

  it('holds the pincers in front and the stinger above its back', () => {
    const creature = create();
    creature.update(TICK);
    const head = creature.pose.bodyNodes[0]!;
    const [left, right, stinger] = tipsOf(creature);
    expect(left!.z).toBeGreaterThan(head.z + 0.5);
    expect(right!.z).toBeGreaterThan(head.z + 0.5);
    expect(left!.x).toBeGreaterThan(0);
    expect(right!.x).toBeLessThan(0);
    expect(stinger!.y).toBeGreaterThan(head.y + 0.3);
    expect(stinger!.z).toBeGreaterThan(creature.pose.bodyNodes[3]!.z - 0.3);
    for (const { points } of creature.pose.appendages) {
      for (const point of points) expect(point.y).toBeGreaterThan(0.05);
    }
  });

  it('sways gently and carries its appendages along', () => {
    const creature = create();
    creature.update(TICK);
    const first = tipsOf(creature)[2]!.clone();
    let farthest = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK);
      farthest = Math.max(farthest, tipsOf(creature)[2]!.distanceTo(first));
    }
    expect(farthest).toBeGreaterThan(0.01);
    expect(farthest).toBeLessThan(0.3);
    for (let time = 0; time < 1; time += TICK) creature.update(TICK, { x: 0, z: 1 });
    const head = creature.pose.bodyNodes[0]!;
    expect(head.z).toBeGreaterThan(1);
    expect(tipsOf(creature)[0]!.distanceTo(head)).toBeLessThan(1.2);
  });

  it('moves its appendages with the origin shift', () => {
    const creature = create();
    const before = tipsOf(creature)[2]!.clone();
    creature.shift(10, 20);
    expect(tipsOf(creature)[2]!.x).toBeCloseTo(before.x - 10);
    expect(tipsOf(creature)[2]!.z).toBeCloseTo(before.z - 20);
  });

  it('keeps its appendages when the editor cuts body nodes', () => {
    const cut = setBodyCount(SCORPION, 1);
    expect(validateDefinition(cut)).toEqual([]);
    expect(cut.appendages).toHaveLength(SCORPION.appendages!.length);
  });
});
