import { describe, expect, it } from 'vitest';
import { atModelSize, LIVING_SCALE, scaleCreature } from '../shared/creature-scale';
import { validateDefinition, type CreatureDefinition } from '../shared/creature-definition';
import { HARVESTMAN, PRESETS, SCIFI_HARVESTMAN, SCIFI_SCORPION, SCORPION } from '../shared/presets';

/** what the creature walks with: two presets that share it move alike */
const skeletonOf = ({ stanceHeight, body, legs, gait, movement }: CreatureDefinition) => ({
  stanceHeight,
  body: body.map(({ size, spacing }) => ({ size, spacing })),
  legs: legs.map(({ mount, heading, reach, phase, segments }) => ({ mount, heading, reach, phase, segments })),
  gait,
  movement,
});

const rounded = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_key, v: unknown) => (typeof v === 'number' ? Number(v.toFixed(6)) : v))) as unknown;

describe.each([
  [SCIFI_SCORPION, SCORPION],
  // the sci-fi harvestman is a giant: compared at the size of the original
  [scaleCreature(atModelSize(SCIFI_HARVESTMAN), LIVING_SCALE), HARVESTMAN],
])('$id', (variant, original) => {
  it('is a buildable preset of its own that walks like the original', () => {
    expect(PRESETS.map(({ id }) => id)).toContain(variant.id);
    expect(PRESETS).toContain(original);
    expect(variant.id).not.toBe(original.id);
    expect(validateDefinition(variant)).toEqual([]);
    expect(rounded(skeletonOf(variant))).toEqual(rounded(skeletonOf(original)));
  });

  it('wears opaque armor', () => {
    for (const { skin } of [...variant.body, ...variant.legs]) expect(skin).toBe('lacquer');
    expect(variant.translucency).toBeUndefined();
  });
});

describe('orb eyes', () => {
  it('are worn by the harvestman variant only', () => {
    expect(SCIFI_HARVESTMAN.eyeOrb).toBeDefined();
    expect(HARVESTMAN.eyeOrb).toBeUndefined();
  });
});
