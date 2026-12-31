import de from './locales/de.json';
import en from './locales/en.json';

export const LOCALES = { en, de } as const;
/** the language chosen in the game, else the one of the browser; read by key, as nothing outside is imported */
const stored = (globalThis.localStorage as Storage | undefined)?.getItem('spider.language');
export const language: keyof typeof LOCALES =
  stored === 'de' || stored === 'en' ? stored : navigator.language.startsWith('de') ? 'de' : 'en';

export function t(key: string): string {
  const texts: Record<string, string> = LOCALES[language];
  return texts[key] ?? key;
}
