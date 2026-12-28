import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { hitOrgan, organsWithin } from './breaking';
import { growPlant } from './grow';
import { placeOrgans, type PlantOrgan } from './organs';
import { PLANT_PRESETS } from './presets';

const pods: PlantOrgan = {
  node: 1, shape: 'pods', color: '#fff', position: new Vector3(0, 2, 0), direction: new Vector3(0, -1, 0), size: 1, tint: 0.5, roll: 0,
};

describe('pod fruits', () => {
  it('are hit along their length, not above where they hang', () => {
    const forward = new Vector3(0, 0, -1);
    expect(hitOrgan([pods], new Vector3(0, 1.1, 3), forward)?.organ).toBe(pods);
    expect(hitOrgan([pods], new Vector3(0, 2.4, 3), forward)).toBeNull();
  });
  it('are reached by a blast at their lower end', () => {
    expect(organsWithin([pods], new Vector3(0, 0.8, 0), 0.3)).toEqual([pods]);
  });
});

describe('grown pods', () => {
  it('stick out sideways instead of hanging', () => {
    const { settings, shape } = PLANT_PRESETS.broadleaf;
    const definition = {
      settings: { ...settings, leafDensity: 0, blossomDensity: 0, fruitDensity: 1, fruitShape: 'pods' as const },
      shape: { ...shape, fruitLength: 0.2 },
    };
    const nodes = growPlant(definition, 1, { point: new Vector3(), up: new Vector3(0, 1, 0), scale: 1 });
    const grown = placeOrgans(nodes, definition, 1);
    expect(grown.length).toBeGreaterThan(0);
    for (const { direction } of grown) expect(direction.y).toBeGreaterThanOrEqual(0);
    for (const { direction } of grown) expect(Math.hypot(direction.x, direction.z)).toBeGreaterThan(0.8);
  });
});
