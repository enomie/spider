import de from './locales/de.json';
import en from './locales/en.json';
import { loadText, saveText } from './browser-store';

export const LOCALES = { en, de } as const;
export type Language = keyof typeof LOCALES;

const STORAGE_KEY = 'spider.language';
/** the language chosen earlier, else the one of the browser */
function initialLanguage(): Language {
  const stored = loadText(STORAGE_KEY);
  if (stored === 'en' || stored === 'de') return stored;
  return navigator.language.startsWith('de') ? 'de' : 'en';
}

export let language: Language = initialLanguage();

export function setLanguage(next: Language): void {
  language = next;
  saveText(STORAGE_KEY, next);
}

export function t(key: string): string {
  const texts: Record<string, string> = LOCALES[language];
  return texts[key] ?? key;
}
