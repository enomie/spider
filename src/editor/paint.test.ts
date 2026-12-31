import { describe, expect, it } from 'vitest';
import { brushFor, paintBodyNet } from './paint';
import type { BodyNet } from '../shared/skeleton/body-net-types';

const net: BodyNet = { points: [], triangles: [[0, 1, 2, 'orange'], [2, 1, 3, 'orange']] };

describe('painting', () => {
  it('colors the chosen triangles only', () => {
    expect(paintBodyNet(net, new Set([1]), 'black').triangles.map((t) => t[3])).toEqual(['orange', 'black']);
  });

  it('keeps the net when nothing changes', () => {
    expect(paintBodyNet(net, new Set([0]), 'orange')).toBe(net);
  });
});

describe('brush', () => {
  it('drops a humanoid color on another figure', () => {
    expect(brushFor('skin', false)).toBe('black');
  });

  it('keeps a humanoid color on the humanoid and a shared color everywhere', () => {
    expect(brushFor('skin', true)).toBe('skin');
    expect(brushFor('white', false)).toBe('white');
  });
});
