import { describe, expect, it } from 'vitest';
import { SKINS, validateDefinition, type CreatureDefinition, type Marking, type Skin } from './creature-definition';
import { setBodyCount, setSegmentCount } from './creature-edit';
import { PRESETS, SCORPION } from './presets';

const withSkin = (skin: Skin): CreatureDefinition => ({
  ...SCORPION,
  body: SCORPION.body.map((node) => ({ ...node, skin })),
  legs: SCORPION.legs.map((leg) => ({ ...leg, skin })),
  appendages: SCORPION.appendages!.map((appendage) => ({ ...appendage, skin })),
});

describe('skin', () => {
  it('accepts every skin on every body part', () => {
    for (const skin of SKINS) expect(validateDefinition(withSkin(skin))).toEqual([]);
  });

  it('reports an unknown skin on each kind of body part', () => {
    const problems = validateDefinition(withSkin('scales' as Skin));
    expect(problems).toContain('body node 0: unknown skin');
    expect(problems).toContain('leg pair 0: unknown skin');
    expect(problems).toContain('appendage 0: unknown skin');
  });

  it('keeps the skin through editor changes', () => {
    const edited = setSegmentCount(setBodyCount(withSkin('fur'), SCORPION.body.length + 1), 'all', 3);
    for (const part of [...edited.body, ...edited.legs, ...edited.appendages!]) expect(part.skin).toBe('fur');
  });
});

describe('marking', () => {
  it('reports an unknown marking', () => {
    const body = SCORPION.body.map((node) => ({ ...node, marking: 'dots' as Marking }));
    expect(validateDefinition({ ...SCORPION, body })).toContain('body node 0: unknown marking');
  });
});

describe('presets', () => {
  it('are all buildable', () => {
    for (const preset of PRESETS) expect({ id: preset.id, problems: validateDefinition(preset) }).toEqual({ id: preset.id, problems: [] });
  });
});
