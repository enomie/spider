import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TIGER } from '../../shared/skeleton/tiger';
import { createBodyNet, mirrorBodyNet } from './body-net';
import { buildSkeleton, computePose } from './skeleton';

const segments = buildSkeleton(TIGER);
const poses = computePose(segments, {}, new Vector3(0, TIGER.rootHeight, 0));
const net = createBodyNet(segments, poses);
const full = mirrorBodyNet(net, segments);

describe('body net', () => {
  it('stores only the left half', () => {
    expect(Math.min(...net.points.map(({ p }) => p[0]))).toBeGreaterThanOrEqual(0);
  });

  it('is closed once mirrored', () => {
    const edges = new Map<string, number>();
    for (const corners of full.triangles) {
      for (let i = 0; i < 3; i++) {
        const key = `${corners[i]}>${corners[(i + 1) % 3]}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    const open = [...edges].filter(([key, count]) => count !== 1 || edges.get(key.split('>').reverse().join('>')) !== 1);
    expect(open.length).toBe(0);
  });

  it('binds every point to at most four segments, weights adding up to one', () => {
    for (const { w } of full.points) {
      expect(w.length).toBeLessThanOrEqual(4);
      expect(w.reduce((sum, [, weight]) => sum + weight, 0)).toBeCloseTo(1, 5);
    }
  });

  it('covers every segment but the eyes', () => {
    const bound = new Set(full.points.flatMap(({ w }) => w.map(([i]) => i)));
    const bare = segments.filter(({ definition }, i) => definition.name !== 'eye' && !bound.has(i)).map((s) => s.id);
    expect(bare).toEqual([]);
  });

  it('stays low in points', () => {
    expect(full.points.length).toBeGreaterThan(500);
    expect(full.points.length).toBeLessThan(6000);
  });
});
