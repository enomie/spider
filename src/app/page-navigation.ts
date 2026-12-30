import { t } from './i18n';

/** The pages of the build, as the menu lists them; hrefs stay relative so `dist/` works from any folder. */
export const PAGES = [
  { id: 'game', href: './index.html', labelKey: 'navigation.game' },
  { id: 'plants', href: './plants.html', labelKey: 'navigation.plants' },
  { id: 'editor', href: './editor.html', labelKey: 'navigation.editor' },
  { id: 'locomotion', href: './locomotion-test.html', labelKey: 'navigation.locomotion' },
] as const;

export type PageId = (typeof PAGES)[number]['id'];

/** Links to all pages, the current one marked; they open in the same tab. */
export function createPageNavigation(current: PageId) {
  const root = document.createElement('nav');
  root.className = 'page-navigation';
  const links = PAGES.map((page) => {
    const link = document.createElement('a');
    link.href = page.href;
    if (page.id === current) link.setAttribute('aria-current', 'page');
    root.append(link);
    return [link, page.labelKey] as const;
  });
  /** writes the texts in the current language */
  const relabel = (): void => {
    root.setAttribute('aria-label', t('navigation.label'));
    for (const [link, key] of links) link.textContent = t(key);
  };
  relabel();
  return { root, relabel };
}
