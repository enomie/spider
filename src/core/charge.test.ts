import { describe, expect, it } from 'vitest';
import { createCharge } from './charge';
import { createImpact } from './impact';
import { chargedSpeed, MIN_POWER } from './jump';

describe('charge', () => {
  it('builds up only while held and is spent once', () => {
    const charge = createCharge(2);
    charge.step(1);
    expect(charge.power).toBe(0);
    charge.start();
    charge.step(1);
    expect(charge.take()).toBe(0.5);
    expect(charge.power).toBe(0);
    expect(charge.isHeld).toBe(false);
  });

  it('jumps slower the less it was charged', () => {
    expect(chargedSpeed(10, 0)).toBe(10 * MIN_POWER);
    expect(chargedSpeed(10, 1)).toBe(10);
  });

  it('tells of a hard hit once', () => {
    const impact = createImpact(5);
    impact.hit(4);
    expect(impact.take()).toBe(false);
    impact.hit(6);
    expect(impact.take()).toBe(true);
    expect(impact.take()).toBe(false);
  });
});
