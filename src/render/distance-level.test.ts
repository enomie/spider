import { describe, expect, it } from 'vitest';
import { shellsAt } from './distance-level';

describe('distance level', () => {
  it('draws fewer shells the farther the camera is, down to none', () => {
    const counts = [1, 5, 10, 20, 100].map(shellsAt);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts.at(-1)).toBe(0);
    expect(new Set(counts).size).toBeGreaterThan(2);
  });
});
