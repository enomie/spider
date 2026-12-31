import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createReload } from './reload';

const spot = (x: number) => ({ wrist: new Vector3(x, 0, 0), turn: new Quaternion() });
const spots = { grip: spot(0), magazine: spot(0.1), pouch: spot(0.5) };

describe('changing the magazine', () => {
  it('goes to the magazine, the pouch, back and onto the grip, counting once', () => {
    const reload = createReload();
    const seen: number[] = [];
    let wasOut = false;
    for (let i = 0; i < 200; i++) {
      const at = reload.step(1 / 60, i === 0, spots);
      if (!at) break;
      seen.push(at.wrist.x);
      wasOut ||= reload.isOut;
    }
    expect(Math.max(...seen)).toBeCloseTo(0.5);
    expect(seen.at(-1)).toBe(0);
    expect(wasOut).toBe(true);
    expect(reload.done).toBe(1);
    expect(reload.step(1 / 60, false, spots)).toBeNull();
  });
});
