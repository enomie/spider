import { describe, expect, it } from 'vitest';
import { DEFAULT_FIGURE_COLORS, FIGURE_SHADES, hexOf } from '../shared/skeleton/body-palette';
import { readFigureColors } from './figure-colors';

describe('figure colors', () => {
  it('keeps chosen shades and replaces anything else by the default', () => {
    const colors = readFigureColors(JSON.stringify({ skin: FIGURE_SHADES.skin[3], hair: 123, lips: 'red' }));
    expect(colors).toEqual({ ...DEFAULT_FIGURE_COLORS, skin: FIGURE_SHADES.skin[3] });
    expect(readFigureColors('not json')).toEqual(DEFAULT_FIGURE_COLORS);
    expect(readFigureColors(null)).toEqual(DEFAULT_FIGURE_COLORS);
  });

  it('colors skin from the figure and clothes from the palette', () => {
    const figure = { ...DEFAULT_FIGURE_COLORS, skin: FIGURE_SHADES.skin[2] };
    expect(hexOf('skin', figure)).toBe(FIGURE_SHADES.skin[2]);
    expect(hexOf('olive', figure)).toBe(hexOf('olive', DEFAULT_FIGURE_COLORS));
  });
});
