import { describe, expect, it } from 'vitest';
import de from './locales/de.json';
import en from './locales/en.json';
import { PICKER_GROUPS } from './creature-picker';
import { setLanguage, t } from './i18n';

describe('translations', () => {
  it('have the same keys in both languages', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
  });

  it('name every group of the dropdown and everyone in it', () => {
    for (const { key, entries } of PICKER_GROUPS) {
      for (const used of [key, ...entries.map((entry) => entry.key)]) expect(en).toHaveProperty([used]);
    }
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
