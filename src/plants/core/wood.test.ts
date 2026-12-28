import { describe, expect, it } from 'vitest';
import { growPlant, PLANT_PRESETS } from './';

function plant(lignification: number) {
  const preset = PLANT_PRESETS.shrub;
  return growPlant({ ...preset, settings: { ...preset.settings, lignification } }, 2);
}

describe('lignification', () => {
  it('leaves everything green at zero', () => {
    expect(plant(0).every((node) => node.wood === 0)).toBe(true);
  });

  it('turns the thick old parts woody first and keeps the tips green', () => {
    const nodes = plant(0.6);
    expect(nodes[0]!.wood).toBe(1);
    expect(nodes.at(-1)!.wood).toBe(0);
    for (const node of nodes.slice(1)) expect(node.wood).toBeLessThanOrEqual(nodes[node.parent]!.wood);
  });

  it('spreads with the setting', () => {
    const total = (lignification: number) => plant(lignification).reduce((sum, node) => sum + node.wood, 0);
    expect(total(1)).toBeGreaterThan(total(0.5));
  });
});
