import { describe, expect, it } from 'vitest';
import { SKINS, validateDefinition, type CreatureDefinition, type Marking, type Skin } from './creature-definition';
import { setBodyCount, setSegmentCount } from './creature-edit';
import { ANT_SOLDIER, ANT_WORKER } from './ants';
import { BANDED_CENTIPEDE, HOUSE_CENTIPEDE } from './centipedes';
import { HARVESTMAN, SCORPION, WOLF_SPIDER, ZEBRA_SPIDER } from './presets';

const withSkin = (skin: Skin): CreatureDefinition => ({
  ...SCORPION,
  body: SCORPION.body.map((node) => ({ ...node, skin })),
  legs: SCORPION.legs.map((leg) => ({ ...leg, skin })),
  appendages: SCORPION.appendages!.map((appendage) => ({ ...appendage, skin })),
});

describe('skin', () => {
  it.each(SKINS)('accepts %s on every body part', (skin) => {
    expect(validateDefinition(withSkin(skin))).toEqual([]);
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

describe('preset skins', () => {
  it.each([SCORPION, BANDED_CENTIPEDE].map((preset) => [preset.id, preset] as const))(
    'gives every body part of %s gloss',
    (_id, preset) => {
      for (const part of [...preset.body, ...preset.legs, ...preset.appendages!]) expect(part.skin).toBe('gloss');
    },
  );
});

describe('fur presets', () => {
  it.each([WOLF_SPIDER, ZEBRA_SPIDER].map((preset) => [preset.id, preset] as const))(
    'gives every body part of %s fur',
    (_id, preset) => {
      for (const part of [...preset.body, ...preset.legs, ...preset.appendages!]) expect(part.skin).toBe('fur');
    },
  );
});

describe('translucent presets', () => {
  it('makes the body of the harvestman translucent', () => {
    for (const node of HARVESTMAN.body) expect(node.skin).toBe('translucent');
  });

  it.each([ANT_WORKER, ANT_SOLDIER].map((preset) => [preset.id, preset] as const))(
    'shapes and colors %s like a wood ant, only thorax and waist translucent',
    (_id, preset) => {
      expect(preset.body.map((node) => node.shape)).toEqual(['head', 'thorax', 'scale', 'gaster']);
      expect(preset.body.map((node) => node.skin)).toEqual(['lacquer', 'translucent', 'translucent', 'lacquer']);
      const [, thorax, , gaster] = preset.body;
      expect(thorax!.color! >> 16).toBeGreaterThan((gaster!.color! >> 16) * 3);
    },
  );
});

describe('translucent legs', () => {
  it.each([HARVESTMAN, ANT_WORKER, ANT_SOLDIER, HOUSE_CENTIPEDE].map((preset) => [preset.id, preset] as const))(
    'makes the legs of %s translucent',
    (_id, preset) => {
      for (const leg of preset.legs) expect(leg.skin).toBe('translucent');
    },
  );

  it('keeps more of their own color in the ants and lets them reflect more', () => {
    for (const ant of [ANT_WORKER, ANT_SOLDIER]) {
      expect(ant.translucency!.pigment).toBeGreaterThan(0.7);
      expect(ant.translucency!.luster).toBeGreaterThan(0.7);
    }
  });
});

describe('harvestman colors', () => {
  it('is a dull beige, without a red cast in skin or light', () => {
    const { colors, translucency } = HARVESTMAN;
    for (const color of [colors!.body, colors!.legs, translucency!.tissue!, translucency!.light!]) {
      expect((color >> 16) - ((color >> 8) & 0xff)).toBeLessThan(0x20);
    }
  });
});

describe('mottling', () => {
  it.each([WOLF_SPIDER, ZEBRA_SPIDER].map((preset) => [preset.id, preset] as const))('mottles %s from a darker to a lighter tone', (_id, preset) => {
    const { dark, light } = preset.mottling!;
    expect(dark).toBeLessThan(preset.colors!.body);
    expect(light).toBeGreaterThan(preset.colors!.body);
  });
});

describe('marking', () => {
  it('reports an unknown marking', () => {
    const body = SCORPION.body.map((node) => ({ ...node, marking: 'dots' as Marking }));
    expect(validateDefinition({ ...SCORPION, body })).toContain('body node 0: unknown marking');
  });

  it('draws a stripe and chevrons on the wolf spider, bands on the zebra spider and the banded centipede', () => {
    expect(WOLF_SPIDER.body.map((node) => node.marking)).toEqual(['stripe', 'chevrons']);
    for (const part of [ZEBRA_SPIDER.body[1]!, ...ZEBRA_SPIDER.legs]) expect(part.marking).toBe('bands');
    for (const node of BANDED_CENTIPEDE.body) expect(node.marking).toBe('bands');
  });
});

describe('backlight', () => {
  it('shines stronger through the harvestman than through the others', () => {
    expect(HARVESTMAN.backlight).toBeGreaterThan(1);
    for (const preset of [WOLF_SPIDER, ZEBRA_SPIDER, SCORPION, BANDED_CENTIPEDE]) expect(preset.backlight).toBeUndefined();
  });
});

describe('house centipede look', () => {
  it('has its own colors, stripes on the body and bands on the legs', () => {
    expect(HOUSE_CENTIPEDE.colors).toBeDefined();
    for (const node of HOUSE_CENTIPEDE.body) expect(node.marking).toBe('stripes');
    for (const leg of HOUSE_CENTIPEDE.legs) expect(leg.marking).toBe('bands');
    expect(validateDefinition(HOUSE_CENTIPEDE)).toEqual([]);
  });
});
