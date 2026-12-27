import { describe, expect, it } from 'vitest';
import { PRESETS } from '../shared/presets';
import de from './locales/de.json';
import en from './locales/en.json';
import { setLanguage, t } from './i18n';

describe('translations', () => {
  it('have the same keys in both languages', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
  });

  it('name every preset', () => {
    for (const { id } of PRESETS) expect(en).toHaveProperty([`preset.${id}`]);
  });
});

describe('language switch', () => {
  it('translates into the chosen language', () => {
    setLanguage('de');
    expect(t('menu.resume')).toBe(de['menu.resume']);
    setLanguage('en');
    expect(t('menu.resume')).toBe(en['menu.resume']);
  });
});
