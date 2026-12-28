import { describe, expect, it } from 'vitest';
import { atModelSize, LIVING_SCALE, scaleCreature } from './creature-scale';
import { METAL_SPIDER } from './metal-spider';
import { PRESETS, WOLF_SPIDER } from './presets';

describe('creature size', () => {
  it('shrinks every living creature by the same factor', () => {
    // the metal spider, the warrior, the sci-fi harvestman and the tanker are meant to tower over the others
    for (const preset of PRESETS) if (preset !== METAL_SPIDER && !['scifiWarrior', 'scifiHarvestman', 'scifiTanker'].includes(preset.id)) expect(preset.scale).toBeCloseTo(LIVING_SCALE, 10);
  });

  it('brings the top of the metal spider to two meters', () => {
    const top = METAL_SPIDER.stanceHeight + Math.max(...METAL_SPIDER.body.map(({ size }) => size[1] / 2));
    expect(top).toBeCloseTo(2, 1);
  });

  it('scales lengths with the factor and speeds with its root', () => {
    const big = scaleCreature(atModelSize(WOLF_SPIDER), 4);
    const model = atModelSize(WOLF_SPIDER);
    expect(big.stanceHeight).toBeCloseTo(model.stanceHeight * 4);
    expect(big.legs[0]!.segments[0]!.length).toBeCloseTo(model.legs[0]!.segments[0]!.length * 4);
    expect(big.movement.speed).toBeCloseTo(model.movement.speed * 2);
    expect(big.gait.minCadence).toBeCloseTo(model.gait.minCadence / 2);
    expect(big.scale).toBeCloseTo(4);
  });
});
