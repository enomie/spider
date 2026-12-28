import { describe, expect, it } from 'vitest';
import { createPictureQuads, pictureCell } from './impostor';

describe('impostor', () => {
  it('faces its own up, so instances laid on a round world are lit from their sky', () => {
    const normal = createPictureQuads().getAttribute('normal');
    for (let i = 0; i < normal.count; i++) expect([normal.getX(i), normal.getY(i), normal.getZ(i)]).toEqual([0, 1, 0]);
  });

  it('gives every plant of an atlas a cell of its own', () => {
    const cells = Array.from({ length: 12 }, (_, i) => pictureCell(i, 12));
    expect(new Set(cells.map(({ column, row }) => `${column},${row}`)).size).toBe(12);
    for (const { column, row, columns, rows } of cells) expect(column < columns && row < rows).toBe(true);
  });
});
