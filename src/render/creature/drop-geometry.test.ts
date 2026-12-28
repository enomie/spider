import { describe, expect, it } from 'vitest';
import { createDropGeometry } from './drop-geometry';

const corners = (geometry: ReturnType<typeof createDropGeometry>) => {
  const positions = geometry.getAttribute('position');
  return Array.from({ length: positions.count }, (_, i) => ({ x: positions.getX(i), y: positions.getY(i), z: positions.getZ(i) }));
};

describe('drop tip', () => {
  it('is one closed surface', () => {
    const index = createDropGeometry({ ratio: 4, curve: 1, teeth: 0.4 }).getIndex()!;
    const edges = new Map<string, number>();
    for (let i = 0; i < index.count; i += 3) {
      const triangle = [0, 1, 2].map((k) => index.getX(i + k));
      triangle.forEach((a, k) => {
        const b = triangle[(k + 1) % 3]!;
        edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
      });
    }
    for (const [edge, count] of edges) {
      expect(count).toBe(1);
      expect(edges.get(edge.split('>').reverse().join('>'))).toBe(1);
    }
  });

  it('has a round bulb around its attach point and ends in a point at one', () => {
    const points = corners(createDropGeometry({ ratio: 4 }));
    // behind the attach point every corner lies on a ball, one radius across and a radius deep
    for (const { x, y, z } of points.filter((point) => point.y <= 0)) expect(Math.hypot(x, y * 4, z)).toBeCloseTo(1, 5);
    const tip = points.filter((point) => point.y > 0.999);
    expect(tip).toHaveLength(1);
    expect(tip[0]!.x).toBeCloseTo(0, 5);
  });

  it('keeps the side it curves to straight and bends it on request', () => {
    const straight = corners(createDropGeometry({ ratio: 4 }));
    // the outermost corner toward +z of every ring along the shaft, and the point itself
    for (const y of new Set(straight.filter((point) => point.y >= 0).map((point) => point.y))) {
      expect(Math.max(...straight.filter((point) => point.y === y).map((point) => point.z))).toBeCloseTo(1, 5);
    }
    const tipOf = (curve: number) => corners(createDropGeometry({ ratio: 4, curve })).find((point) => point.y > 0.999)!.z;
    expect(tipOf(2) - tipOf(0)).toBeCloseTo(2, 5);
  });

  it('narrows from side to side behind the bulb when thin', () => {
    const widest = (thin: number) =>
      Math.max(...corners(createDropGeometry({ ratio: 6, thin })).filter((point) => point.y > 0.4).map((point) => Math.abs(point.x)));
    expect(widest(0.5)).toBeCloseTo(widest(1) / 2, 5);
  });
});
