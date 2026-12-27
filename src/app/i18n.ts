import de from './locales/de.json';
import en from './locales/en.json';

export const LOCALES = { en, de } as const;
export type Language = keyof typeof LOCALES;

const STORAGE_KEY = 'spider.language';
/** absent where the kit is tested */
const storage = globalThis.localStorage as Storage | undefined;

/** the language chosen earlier, else the one of the browser */
function initialLanguage(): Language {
  const stored = storage?.getItem(STORAGE_KEY);
  if (stored === 'en' || stored === 'de') return stored;
  return navigator.language.startsWith('de') ? 'de' : 'en';
}

export let language: Language = initialLanguage();

export function setLanguage(next: Language): void {
  language = next;
  storage?.setItem(STORAGE_KEY, next);
}

export function t(key: string): string {
  const texts: Record<string, string> = LOCALES[language];
  return texts[key] ?? key;
}
