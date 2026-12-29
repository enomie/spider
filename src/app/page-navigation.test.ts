import { describe, expect, it } from 'vitest';
import config from '../../vite.config';
import de from './locales/de.json';
import en from './locales/en.json';
import { PAGES } from './page-navigation';

describe('page navigation', () => {
  it('lists every page of the build', () => {
    expect(PAGES.map((page) => page.href)).toEqual((config.build?.rolldownOptions?.input as string[]).map((file) => `./${file}`));
  });

  it('has a label for every page in every language', () => {
    for (const texts of [de, en] as Record<string, string>[]) {
      for (const page of PAGES) expect(texts[page.labelKey]).toBeTruthy();
    }
  });
});
