import { describe, expect, it } from 'vitest';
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

describe.each([
  [SCIFI_SCORPION, SCORPION],
  [SCIFI_HARVESTMAN, HARVESTMAN],
])('$id', (variant, original) => {
  it('is a buildable preset of its own that walks like the original', () => {
    expect(PRESETS).toContain(variant);
    expect(PRESETS).toContain(original);
    expect(variant.id).not.toBe(original.id);
    expect(validateDefinition(variant)).toEqual([]);
    expect(skeletonOf(variant)).toEqual(skeletonOf(original));
  });

  it('wears opaque armor', () => {
    for (const { skin } of [...variant.body, ...variant.legs]) expect(skin).toBe('lacquer');
    expect(variant.translucency).toBeUndefined();
  });
});

describe('glass eyes', () => {
  it('are worn by the harvestman variant only', () => {
    expect(SCIFI_HARVESTMAN.eyeGlass).toBeDefined();
    expect(HARVESTMAN.eyeGlass).toBeUndefined();
  });
});
