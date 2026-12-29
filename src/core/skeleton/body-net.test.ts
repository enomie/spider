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

  it('has each paw as one surface with its leg', () => {
    const reached = new Set([0]);
    for (let grown = true; grown; ) {
      grown = false;
      for (const [a, b, c] of full.triangles) {
        const corners = [a, b, c];
        if (corners.some((i) => reached.has(i)) && !corners.every((i) => reached.has(i))) {
          corners.forEach((i) => reached.add(i));
          grown = true;
        }
      }
    }
    const toes = full.points.flatMap(({ w }, i) => (/^(front|hind)(Digit|Tips)/.test(segments[w[0]![0]]!.definition.name) ? [i] : []));
    expect(toes.length).toBeGreaterThan(0);
    expect(toes.filter((i) => !reached.has(i))).toEqual([]);
  });

  // a cat has no thumb behind: the bone stays for the grip, without a surface of its own
  it('covers every segment but the eyes and the hind thumbs', () => {
    const bound = new Set(full.points.flatMap(({ w }) => w.map(([i]) => i)));
    const bare = segments.filter(({ definition }, i) => !/^(eye|hindThumb|hindThumbTip)$/.test(definition.name) && !bound.has(i)).map((s) => s.id);
    expect(bare).toEqual([]);
  });

  it('stays low in points', () => {
    expect(full.points.length).toBeGreaterThan(500);
    expect(full.points.length).toBeLessThan(6000);
  });
});
