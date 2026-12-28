import { describe, expect, it } from 'vitest';
import type { BodyNet } from '../core/skeleton/body-net';
import { paintBodyNet } from './paint';

const net: BodyNet = { points: [], triangles: [[0, 1, 2, 'orange'], [2, 1, 3, 'orange']] };

describe('painting', () => {
  it('colors the chosen triangles only', () => {
    expect(paintBodyNet(net, new Set([1]), 'black').triangles.map((t) => t[3])).toEqual(['orange', 'black']);
  });

  it('keeps the net when nothing changes', () => {
    expect(paintBodyNet(net, new Set([0]), 'orange')).toBe(net);
  });
});
