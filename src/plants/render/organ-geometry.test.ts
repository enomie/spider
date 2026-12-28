import { describe, expect, it } from 'vitest';
import { createOrganGeometry } from './organ-geometry';

describe('pod pair', () => {
  const geometry = createOrganGeometry('pods');
  const positions = geometry.getAttribute('position');
  const points = Array.from({ length: positions.count }, (_, i) => ({ x: positions.getX(i), y: positions.getY(i), z: positions.getZ(i) }));

  it('is two drops that start at the fixing point and end within the organ length', () => {
    expect(Math.min(...points.map((point) => point.z))).toBeGreaterThan(-0.05);
    expect(Math.max(...points.map((point) => point.z))).toBeCloseTo(1, 1);
    // one point each: the two tips part to both sides
    const tips = points.filter((point) => point.z > 0.8 && Math.abs(point.x) > 0.05);
    expect(tips.some((point) => point.x > 0) && tips.some((point) => point.x < 0)).toBe(true);
  });

  it('is round at the branch and pointed at the far end', () => {
    const width = (from: number, to: number) =>
      Math.max(...points.filter((point) => point.z >= from && point.z <= to).map((point) => Math.abs(point.y)));
    expect(width(0.05, 0.25)).toBeGreaterThan(2 * width(0.75, 1));
  });

  it('is colored by its instance and stays cheap', () => {
    expect(geometry.getAttribute('color').count).toBe(positions.count);
    expect(geometry.getIndex()!.count / 3).toBeLessThan(500);
  });
});
