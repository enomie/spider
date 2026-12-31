/** What is remembered in the browser between visits. */

/** absent where the kit is tested */
const storage = (): Storage | undefined => globalThis.localStorage as Storage | undefined;

export const loadText = (key: string): string | null | undefined => storage()?.getItem(key);

export const saveText = (key: string, text: string): void => storage()?.setItem(key, text);

/** the fields of a stored JSON object; none if there is nothing, or it is not ours */
export function parseRecord(text: string | null | undefined): Partial<Record<string, unknown>> {
  try {
    return (JSON.parse(text ?? '{}') ?? {}) as Partial<Record<string, unknown>>;
  } catch {
    return {};
  }
}
