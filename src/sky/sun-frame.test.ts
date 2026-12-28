import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { setSunFrame } from './sun-frame';

describe('sun frame', () => {
  it('is square to the sun, also with the sun straight above or below', () => {
    for (const [x, y, z] of [[0, 1, 0], [0, -1, 0], [0.5, 0.7, 0.3], [1, 0, 0]] as const) {
      const sun = new Vector3(x, y, z).normalize();
      const side = new Vector3();
      const rise = new Vector3();
      setSunFrame(sun, side, rise);
      expect(side.length()).toBeCloseTo(1);
      expect(rise.length()).toBeCloseTo(1);
      expect(side.dot(sun)).toBeCloseTo(0);
      expect(rise.dot(sun)).toBeCloseTo(0);
      expect(rise.dot(side)).toBeCloseTo(0);
    }
  });
});
