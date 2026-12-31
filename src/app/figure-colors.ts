/** The colors of the humanoid as chosen in the body editor, remembered in the browser for editor and demo. */
import { DEFAULT_FIGURE_COLORS, FIGURE_COLOR_NAMES, FIGURE_SHADES, type FigureColors } from '../shared/skeleton/body-palette';
import { loadText, parseRecord, saveText } from './browser-store';

const STORAGE_KEY = 'spider.figureColors';

/** anything but a known shade falls back to the default */
export function readFigureColors(text: string | null | undefined): FigureColors {
  const stored = parseRecord(text);
  const colors = { ...DEFAULT_FIGURE_COLORS };
  for (const name of FIGURE_COLOR_NAMES) {
    const shade = stored[name];
    if ((FIGURE_SHADES[name] as readonly unknown[]).includes(shade)) colors[name] = shade as number;
  }
  return colors;
}

export const loadFigureColors = (): FigureColors => readFigureColors(loadText(STORAGE_KEY));

export function saveFigureColors(colors: FigureColors): void {
  saveText(STORAGE_KEY, JSON.stringify(colors));
}
