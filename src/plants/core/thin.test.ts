import { describe, expect, it } from 'vitest';
import { growPlant, placeLeaves, PLANT_PRESETS, thinPlant } from './';

describe('thinPlant', () => {
  const definition = PLANT_PRESETS.broadleaf;
  const nodes = growPlant(definition, 1);
  const plant = { nodes, leaves: placeLeaves(nodes, definition, 1) };
  const thin = thinPlant(plant, 0.04, 4);

  it('drops twigs and keeps the rest connected', () => {
    expect(thin.nodes.length).toBeLessThan(nodes.length / 2);
    thin.nodes.forEach((node, index) => {
      expect(node.parent).toBeLessThan(index);
      if (index > 0) expect(node.parent).toBeGreaterThanOrEqual(0);
    });
  });

  it('keeps fewer, larger leaves', () => {
    expect(thin.leaves).toHaveLength(Math.ceil(plant.leaves.length / 4));
    expect(thin.leaves[0]!.size).toBeCloseTo(plant.leaves[0]!.size * 2);
  });

  it('always keeps the stem', () => {
    expect(thinPlant(plant, 100, 4).nodes).toHaveLength(nodes.filter((node) => node.order === 0).length);
  });
});
