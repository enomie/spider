import { describe, expect, it } from 'vitest';
import { ANIMAL_COATS } from '../../shared/skeleton/animal-coats';
import { buildCoatAttributes, STRIPE } from './coat-attributes';
import type { BodyNet } from '../../shared/skeleton/body-net-types';
import type { Segment } from '../../shared/skeleton/segment-types';

const segments = [{ definition: { name: 'chest', part: 'trunk' } }] as unknown as Segment[];
const w = [[0, 1]] as const;
/** two triangles folded along an edge, one bare */
const net: BodyNet = {
  points: [
    { p: [0, 0, 0], w },
    { p: [1, 0, 0], w },
    { p: [0, 1, 0], w },
    { p: [0, 0, -1], w },
  ],
  triangles: [
    [0, 1, 2, 'orange'],
    [1, 0, 3, 'pink'],
  ],
};

describe('coat attributes', () => {
  const { normal, hairLength, stripe } = buildCoatAttributes(net, segments, ANIMAL_COATS.tiger);
  const at = (values: number[], corner: number, size = 1) => values.slice(corner * size, (corner + 1) * size);

  it('gives a point shared by two triangles one normal, so the shells stay closed', () => {
    // point 0 is corner 0 of the first triangle and corner 1 of the second
    expect(at(normal, 0, 3)).toEqual(at(normal, 4, 3));
  });

  it('keeps bare skin bare and tapers the fur toward it', () => {
    expect(hairLength.slice(3)).toEqual([0, 0, 0]);
    expect(hairLength[0]).toBe(0);
    expect(hairLength[2]).toBeGreaterThan(0);
  });

  it('stripes only the coat color', () => {
    const { band, none } = STRIPE;
    expect(stripe).toEqual([band, band, band, none, none, none]);
  });
});
