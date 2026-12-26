import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BODY_SHAPES } from '../shared/creature-definition';
import { shapePoint, TERGITES, tergiteRise } from './body-shapes';

const at = (shape: (typeof BODY_SHAPES)[number], x: number, y: number, z: number) => shapePoint(shape, new Vector3(x, y, z));

describe('body shapes', () => {
  it('narrows the head toward the front', () => {
    expect(at('head', 0.8, 0, 0.6).x).toBeLessThan(at('head', 0.8, 0, -0.6).x);
  });

  it('gives the thorax two humps with a saddle between them', () => {
    const saddle = at('thorax', 0, 1, 0).y;
    expect(at('thorax', 0, 1, 0.45).y).toBeGreaterThan(saddle * 1.6);
    expect(at('thorax', 0, 1, -0.45).y).toBeGreaterThan(saddle * 1.4);
  });

  it('makes the scale flat and upright', () => {
    expect(at('scale', 0, 0, 1).z).toBeLessThan(0.4);
    expect(at('scale', 0, 1, 0).y).toBeGreaterThan(2);
  });

  it('draws the gaster out into a hanging point', () => {
    const rear = at('gaster', 0, 0, -1);
    expect(rear.z).toBeLessThan(-1);
    expect(rear.y).toBeLessThan(0);
  });

  it('raises the rear edge of a plate over the one behind and flattens its belly', () => {
    expect(at('plate', 0, 1, -0.6).y).toBeGreaterThan(at('plate', 0, 1, 0.6).y * 1.2);
    expect(at('plate', 0, -1, 0).y).toBeGreaterThan(-0.7);
  });

  it('narrows the shield toward the front and flattens its back', () => {
    expect(at('shield', 0.8, 0, 0.6).x).toBeLessThan(at('shield', 0.8, 0, -0.6).x * 0.85);
    expect(at('shield', 0, 0.7, 0).y).toBeLessThan(0.6);
  });

  it('lets each ring of the gaster stand over the one behind', () => {
    const edge = (TERGITES.share - 1) * TERGITES.period;
    expect(tergiteRise(0, edge)).toBeGreaterThan(tergiteRise(0, edge - TERGITES.share * TERGITES.period) + 0.9);
    expect(tergiteRise(0, 0.8)).toBe(0);
  });

  it('raises an eye mound on the back of the turret and leaves the belly smooth', () => {
    expect(at('turret', 0, 0.9, 0.44).length()).toBeGreaterThan(1.2);
    expect(at('turret', 0, -1, 0).length()).toBeLessThan(1);
  });
});
