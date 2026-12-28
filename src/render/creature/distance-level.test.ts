import { describe, expect, it } from 'vitest';
import { shellsAt, shellsFor } from './distance-level';

describe('distance level', () => {
  it('draws fewer shells the farther the camera is, down to none', () => {
    const counts = [1, 5, 10, 20, 100].map(shellsAt);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts.at(-1)).toBe(0);
    expect(new Set(counts).size).toBeGreaterThan(2);
  });
});

describe('shells by hair length', () => {
  it('draws short hair with fewer shells, but never so few that they fall apart', () => {
    expect(shellsFor(24, 1)).toBe(24);
    expect(shellsFor(24, 0.5)).toBe(12);
    expect(shellsFor(24, 0.1)).toBe(8);
    expect(shellsFor(6, 0.1)).toBe(6);
  });
});
