import { describe, expect, it } from 'vitest';
import { getSunDirection } from './sun-direction';

describe('sun direction', () => {
  it('turns elevation and azimuth into a unit vector', () => {
    expect(getSunDirection(0, 0).z).toBeCloseTo(1);
    expect(getSunDirection(0, 90).x).toBeCloseTo(1);
    expect(getSunDirection(90, 0).y).toBeCloseTo(1);
    expect(getSunDirection(30, 45).length()).toBeCloseTo(1);
    expect(getSunDirection(30, 45).y).toBeCloseTo(0.5);
  });
});
