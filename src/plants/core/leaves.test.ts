import { describe, expect, it } from 'vitest';
import { growPlant, LEAF_SHAPES, placeLeaves, PLANT_PRESETS, type PlantSettings } from './';

function leaves(settings: Partial<PlantSettings>) {
  const definition = { ...PLANT_PRESETS.shrub, settings: { ...PLANT_PRESETS.shrub.settings, ...settings } };
  return placeLeaves(growPlant(definition, 4), definition, 4);
}

describe('placeLeaves', () => {
  it('has no leaves at density zero and one per leaf place at one', () => {
    expect(leaves({ leafDensity: 0 })).toHaveLength(0);
    const places = growPlant(PLANT_PRESETS.shrub, 4).slice(1).flatMap((node) => node.leafDirections);
    expect(leaves({ leafDensity: 1, leafCluster: 1 })).toHaveLength(places.length);
  });

  it('keeps the leaves that stay when the density rises', () => {
    const sparse = leaves({ leafDensity: 0.3 });
    const dense = leaves({ leafDensity: 0.8 });
    expect(dense.length).toBeGreaterThan(sparse.length);
    expect(dense).toEqual(expect.arrayContaining(sparse));
  });

  it('grows the leaves with the leaf size', () => {
    expect(leaves({ leafDensity: 1, leafSize: 2 })[5]!.size).toBeGreaterThan(leaves({ leafDensity: 1 })[5]!.size);
  });

  it('points leaves away from the stem', () => {
    for (const leaf of leaves({ leafDensity: 1 })) expect(leaf.outward.dot(leaf.along)).toBeCloseTo(0);
  });
});

describe('leaf direction', () => {
  it('follows the stem toward its tip, whichever way the stem runs', () => {
    for (const leafShape of LEAF_SHAPES) {
      for (const leaf of leaves({ leafShape, leafDensity: 1, growthDirection: -1 })) {
        expect(leaf.direction.length()).toBeCloseTo(1);
        expect(leaf.direction.dot(leaf.along)).toBeGreaterThan(0.3);
        expect(leaf.direction.dot(leaf.outward)).toBeGreaterThan(0);
      }
    }
  });
});
