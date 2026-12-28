/** The colors of the humanoid as chosen in the body editor, remembered in the browser for editor and demo. */
import { DEFAULT_FIGURE_COLORS, FIGURE_COLOR_NAMES, FIGURE_SHADES, type FigureColors } from '../shared/skeleton/body-palette';

const STORAGE_KEY = 'spider.figureColors';
/** absent where the kit is tested */
const storage = (): Storage | undefined => globalThis.localStorage as Storage | undefined;

/** anything but a known shade falls back to the default */
export function readFigureColors(text: string | null | undefined): FigureColors {
  let stored: Partial<Record<string, unknown>> = {};
  try {
    stored = (JSON.parse(text ?? '{}') ?? {}) as typeof stored;
  } catch {
    // not ours: the defaults
  }
  const colors = { ...DEFAULT_FIGURE_COLORS };
  for (const name of FIGURE_COLOR_NAMES) {
    const shade = stored[name];
    if ((FIGURE_SHADES[name] as readonly unknown[]).includes(shade)) colors[name] = shade as number;
  }
  return colors;
}

export const loadFigureColors = (): FigureColors => readFigureColors(storage()?.getItem(STORAGE_KEY));

export function saveFigureColors(colors: FigureColors): void {
  storage()?.setItem(STORAGE_KEY, JSON.stringify(colors));
}
