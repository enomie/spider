import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCreature, TICK } from '../core/creature';
import { validateDefinition, type CreatureDefinition } from './creature-definition';
import * as edit from './creature-edit';
import { PRESETS, WOLF_SPIDER } from './presets';

const length = (d: CreatureDefinition, pair = 0) => d.legs[pair]!.segments.reduce((sum, s) => sum + s.length, 0);

describe('editing a definition', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
    world.step();
  });

  /** the definition is valid and a creature made from it runs with finite positions */
  const expectBuildable = (definition: CreatureDefinition) => {
    expect(validateDefinition(definition)).toEqual([]);
    const creature = createCreature({ rapier: RAPIER, world, definition });
    for (let i = 0; i < 60; i++) creature.update(TICK, { x: 0, z: 1 });
    for (const leg of creature.pose.legs) {
      for (const point of leg.points) expect(point.toArray().every(Number.isFinite)).toBe(true);
    }
  };

  it.each([1, 2, 6, 7])('keeps the leg length with %i segments', (segments) => {
    const changed = edit.setSegmentCount(WOLF_SPIDER, 'all', segments);
    expect(changed.legs[0]!.segments).toHaveLength(segments);
    expect(length(changed)).toBeCloseTo(length(WOLF_SPIDER), 6);
    expectBuildable(changed);
  });

  it('changes only the selected pair', () => {
    const changed = edit.setSegment(WOLF_SPIDER, 1, 0, { length: 0.4 });
    expect(changed.legs[1]!.segments[0]!.length).toBe(0.4);
    expect(changed.legs[0]).toBe(WOLF_SPIDER.legs[0]);
  });

  it('keeps the joint range ordered around the rest angle', () => {
    const narrowed = edit.setSegment(WOLF_SPIDER, 0, 1, { max: -50 }).legs[0]!.segments[1]!.joint;
    expect(narrowed).toMatchObject({ min: -50, max: -50, rest: -50 });
    const raised = edit.setSegment(WOLF_SPIDER, 0, 1, { min: 120 }).legs[0]!.segments[1]!.joint;
    expect(raised).toMatchObject({ min: 120, max: 120, rest: 120 });
  });

  it.each(PRESETS.map((p) => [p.id, p] as const))('adds and removes body nodes of %s', (_id, preset) => {
    for (const nodes of [1, 3, preset.body.length + 4, edit.LIMITS.bodyNodes.max]) {
      const changed = edit.setBodyCount(preset, nodes);
      expect(changed.body).toHaveLength(nodes);
      expect(changed.legs.length).toBeGreaterThan(0);
      expect(changed.legs.length).toBeLessThanOrEqual(edit.LIMITS.legPairs.max);
      expectBuildable(changed);
    }
  });

  it('sets the leg pairs of a body node, never removing the last one', () => {
    for (const pairs of [1, 2, 6]) {
      const changed = edit.setPairsOnNode(WOLF_SPIDER, 0, pairs);
      expect(edit.pairsOnNode(changed, 0)).toBe(pairs);
      expectBuildable(changed);
    }
    expect(edit.setPairsOnNode(WOLF_SPIDER, 0, 0).legs).toHaveLength(1);
    const onTail = edit.setPairsOnNode(WOLF_SPIDER, 1, 2);
    expect(edit.pairsOnNode(onTail, 1)).toBe(2);
    expectBuildable(onTail);
  });

  it('builds with extreme values', () => {
    let changed = edit.setStanceHeight(WOLF_SPIDER, 0);
    changed = edit.setGait(changed, 'swingFraction', 5);
    changed = edit.setGait(changed, 'maxStride', -1);
    changed = edit.setMovement(changed, 'speed', 0);
    changed = edit.setLeg(changed, 'all', { heading: 999, reach: 50 });
    expectBuildable(edit.setBend(changed, 999));
  });
});
