/** The variants of the humanoid's parts: how their files are named, and which of them the demo wears. */
export const HUMANOID_PARTS = ['head', 'torso', 'legs'] as const;
export type HumanoidPart = (typeof HUMANOID_PARTS)[number];
/** the variant name of each part; empty is the base one */
export type PartChoice = Readonly<Record<HumanoidPart, string>>;

export const BASE_CHOICE: PartChoice = { head: '', torso: '', legs: '' };

export const partFileName = (part: HumanoidPart, variant: string): string => `humanoid-${part}${variant && `-${variant}`}`;

/** the variants among these file paths, the base one first */
export function variantsOf(part: HumanoidPart, paths: readonly string[]): string[] {
  const pattern = new RegExp(`/humanoid-${part}-([a-z0-9-]+)\\.json$`);
  return ['', ...paths.flatMap((path) => pattern.exec(path)?.[1] ?? []).sort()];
}

/** what a typed name becomes in a file name */
export const toVariantName = (text: string): string =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const STORAGE_KEY = 'spider.parts';
/** absent where the kit is tested */
const storage = (): Storage | undefined => globalThis.localStorage as Storage | undefined;

export function loadPartChoice(): PartChoice {
  let stored: Partial<Record<string, unknown>> = {};
  try {
    stored = (JSON.parse(storage()?.getItem(STORAGE_KEY) ?? '{}') ?? {}) as typeof stored;
  } catch {
    // not ours: the base parts
  }
  const choice = { ...BASE_CHOICE };
  for (const part of HUMANOID_PARTS) {
    const variant = stored[part];
    if (typeof variant === 'string') choice[part] = variant;
  }
  return choice;
}

export function savePartChoice(choice: PartChoice): void {
  storage()?.setItem(STORAGE_KEY, JSON.stringify(choice));
}
