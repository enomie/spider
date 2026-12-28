import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { growPlant, movePlant, placeLeaves, placeOrgans, PLANT_PRESETS, thinPlant, type PlantSettings } from './';

function organs(settings: Partial<PlantSettings>) {
  const definition = { ...PLANT_PRESETS.shrub, settings: { ...PLANT_PRESETS.shrub.settings, blossomDensity: 0, fruitDensity: 0, ...settings } };
  return placeOrgans(growPlant(definition, 4), definition, 4);
}

describe('placeOrgans', () => {
  it('has none at density zero', () => {
    expect(organs({})).toHaveLength(0);
  });

  it('keeps the blossoms that stay when the density rises and fruits are added', () => {
    const sparse = organs({ blossomDensity: 0.3 });
    const dense = organs({ blossomDensity: 0.8, fruitDensity: 0.5 });
    expect(dense.length).toBeGreaterThan(sparse.length);
    expect(dense).toEqual(expect.arrayContaining(sparse));
  });

  it('can keep the fruits to the ends of the shoots, one at every end', () => {
    const shrub = PLANT_PRESETS.shrub;
    const definition = { settings: { ...shrub.settings, blossomDensity: 0, fruitDensity: 1 }, shape: { ...shrub.shape, isFruitAtTips: true } };
    const nodes = growPlant(definition, 4);
    const fruits = placeOrgans(nodes, definition, 4);
    const isTip = (index: number) => !nodes.some((node) => node.parent === index && node.order === nodes[index]!.order);
    expect(fruits.length).toBeGreaterThan(0);
    expect(fruits.every(({ node }) => isTip(node))).toBe(true);
  });

  it('carries the chosen shape and color', () => {
    for (const organ of organs({ blossomDensity: 1, blossomShape: 'umbel', blossomColor: '#112233' })) {
      expect(organ).toMatchObject({ shape: 'umbel', color: '#112233' });
    }
  });

  it('lets fruits hang and opens star blossoms to the sky', () => {
    for (const fruit of organs({ fruitDensity: 1 })) expect(fruit.direction.y).toBeLessThan(0);
    for (const blossom of organs({ blossomDensity: 1, blossomShape: 'star' })) expect(blossom.direction.y).toBeGreaterThan(0);
  });

  it('grows with the size setting', () => {
    expect(organs({ blossomDensity: 1, blossomSize: 2 })[0]!.size).toBeGreaterThan(organs({ blossomDensity: 1 })[0]!.size);
  });

  it('moves with the plant and thins out with it', () => {
    const definition = PLANT_PRESETS.shrub;
    const nodes = growPlant(definition, 4);
    const plant = { nodes, leaves: placeLeaves(nodes, definition, 4), organs: placeOrgans(nodes, definition, 4) };
    const moved = movePlant(plant, new Vector3(10, 0, 0), 0);
    expect(moved.organs![0]!.position.x).toBeCloseTo(plant.organs[0]!.position.x + 10);
    expect(thinPlant(plant, 0, 2).organs!.length).toBeLessThan(plant.organs.length);
  });
});
