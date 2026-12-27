import { describe, expect, it } from 'vitest';
import { climbFor } from './keyboard';

const NEUTRAL = -0.45;

describe('climb of the view', () => {
  it('is level at the start view and a little around it', () => {
    expect(climbFor(NEUTRAL, NEUTRAL, 1)).toBe(0);
    expect(climbFor(NEUTRAL + 0.05, NEUTRAL, 1)).toBe(0);
  });

  it('rises with a flatter view, sinks with a steeper one, and turns around backwards', () => {
    expect(climbFor(NEUTRAL + 0.4, NEUTRAL, 1)).toBeGreaterThan(0.2);
    expect(climbFor(NEUTRAL - 0.4, NEUTRAL, 1)).toBeLessThan(-0.2);
    expect(climbFor(NEUTRAL + 0.4, NEUTRAL, -1)).toBeLessThan(-0.2);
    expect(climbFor(NEUTRAL + 0.4, NEUTRAL, 0)).toBeCloseTo(0);
  });
});
