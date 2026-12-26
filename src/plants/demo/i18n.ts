import de from './locales/de.json';
import en from './locales/en.json';

export const LOCALES = { en, de } as const;
export const language: keyof typeof LOCALES = navigator.language.startsWith('de') ? 'de' : 'en';

export function t(key: string): string {
  const texts: Record<string, string> = LOCALES[language];
  return texts[key] ?? key;
}
