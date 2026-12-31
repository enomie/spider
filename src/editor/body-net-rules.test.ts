import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createBodyNet, mirrorBodyNet } from '../core/skeleton/body-net';
import { buildSkeleton, computePose } from '../core/skeleton/skeleton';
import { addMeshPoint, deleteMeshPoint } from '../mesh-edit/mesh-net-topology';
import { TIGER } from '../shared/skeleton/tiger';
import { createBodyNetRules } from './body-net-rules';
import { netPositions } from './net-geometry';
import type { BodyNet } from '../shared/skeleton/body-net-types';

const segments = buildSkeleton(TIGER);
const net = createBodyNet(segments, computePose(segments, {}, new Vector3()));
const rules = createBodyNetRules(segments);

const openEdges = (whole: BodyNet): number => {
  const edges = new Set(whole.triangles.flatMap(([a, b, c]) => [`${a}>${b}`, `${b}>${c}`, `${c}>${a}`]));
  return [...edges].filter((key) => !edges.has(key.split('>').reverse().join('>'))).length;
};

describe('editing a body net', () => {
  it('stays closed and bound when a point is added and deleted again', () => {
    const [a, b, c] = net.triangles[0]!;
    const middle = [a, b, c].reduce((sum, i) => sum.add(new Vector3(...net.points[i]!.p)), new Vector3()).divideScalar(3);
    const added = addMeshPoint(net, rules, 0, middle)!;
    const { w } = added.net.points[added.index]!;
    expect(w.length).toBeLessThanOrEqual(4);
    expect(w.reduce((sum, [, weight]) => sum + weight, 0)).toBeCloseTo(1, 5);
    expect(openEdges(mirrorBodyNet(added.net, segments))).toBe(0);
    const removed = deleteMeshPoint(added.net, rules, added.index)!;
    expect(removed.points.length).toBe(net.points.length);
    expect(openEdges(mirrorBodyNet(removed, segments))).toBe(0);
  });

  it('binds a new point on the middle line to the left segments only', () => {
    const centre = net.points.flatMap((point, i) => (point.p[0] === 0 ? [i] : []));
    const point = rules.mixedPoint([0, 0, 0], centre.slice(0, 2).map((i) => [net.points[i]!, 0.5] as const), true);
    expect(point.w.every(([i]) => segments[i]!.sign === 1)).toBe(true);
  });

  it('draws two faces for every stored triangle, in their order', () => {
    const positions = netPositions(net);
    expect(positions.length).toBe(net.triangles.length * 2 * 9);
    const first = net.points[net.triangles[1]![0]]!.p;
    expect(positions[18]).toBeCloseTo(first[0], 5);
    expect(positions[27]).toBeCloseTo(-first[0], 5);
  });
});
