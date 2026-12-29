import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { dampShare, moveToward, signedAngle, wrapAngle } from './math';

describe('math', () => {
  it('keeps an angle within half a turn', () => {
    expect(wrapAngle(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2);
  });

  it('measures an angle about an axis, with its direction', () => {
    const [ahead, left, up] = [new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0)];
    expect(signedAngle(ahead, left, up)).toBeCloseTo(Math.PI / 2);
    expect(signedAngle(left, ahead, up)).toBeCloseTo(-Math.PI / 2);
  });

  it('closes on a goal by share or by steps', () => {
    expect(dampShare(2, 0)).toBe(0);
    expect(moveToward(0, 5, 2)).toBe(2);
    expect(moveToward(0, -1, 2)).toBe(-1);
  });
});
