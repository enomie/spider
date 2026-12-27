import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ANT_WINGED } from '../shared/ants';
import { validateDefinition } from '../shared/creature-definition';
import { createWings } from './wings';

const DT = 1 / 120;
const { unfoldTime, spinUpTime } = ANT_WINGED.wingbeat!;

const wingsAfter = (seconds: number, isOpen = true) => {
  const wings = createWings(ANT_WINGED.wings!, ANT_WINGED.wingbeat!);
  for (let t = 0; t < seconds; t += DT) wings.update(DT, isOpen);
  return wings;
};
/** tip of a wing, relative to its mount */
const tip = (wings: ReturnType<typeof createWings>, i: number): Vector3 => {
  const wing = wings.wings[i]!;
  return wing.points[wing.definition.segments.length]!.clone().sub(wing.mount);
};

describe('wings', () => {
  it('are a valid definition of two coupled pairs', () => {
    expect(validateDefinition(ANT_WINGED)).toEqual([]);
    expect(wingsAfter(0, false).wings).toHaveLength(4);
  });

  it('lie back along the body when folded, mirrored', () => {
    const wings = wingsAfter(0, false);
    const left = tip(wings, 0);
    const right = tip(wings, 1);
    expect(left.z).toBeLessThan(0);
    expect(Math.abs(left.x)).toBeLessThan(Math.abs(left.z) / 5);
    expect(right.x).toBeCloseTo(-left.x);
    expect(right.y).toBeCloseTo(left.y);
    expect(wings.preparation).toBe(0);
  });

  it('open to the sides and then beat at full rate', () => {
    const wings = wingsAfter(unfoldTime);
    expect(tip(wings, 0).x).toBeGreaterThan(Math.abs(tip(wings, 0).z));
    expect(wings.preparation).toBeLessThan(1);
    for (let t = 0; t <= spinUpTime; t += DT) wings.update(DT, true);
    expect(wings.preparation).toBe(1);
    expect(wings.wings[0]!.blur).toBe(1);
    const heights = wings.wings[0]!.samples.map((sample) => sample[2]!.y);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.2);
  });

  it('beats a coupled hind wing with its fore wing', () => {
    const wings = createWings(ANT_WINGED.wings!, ANT_WINGED.wingbeat!);
    const raise = (i: number) => Math.asin(tip(wings, i).normalize().y);
    for (let t = 0; t < unfoldTime + spinUpTime / 3; t += DT) {
      wings.update(DT, true);
    }
    const [fore, hind] = [raise(0), raise(2)];
    wings.update(DT * 3, true);
    expect(Math.sign(raise(2) - hind)).toBe(Math.sign(raise(0) - fore));
  });

  it('fold again when let be', () => {
    const wings = wingsAfter(1);
    for (let t = 0; t < 1; t += DT) wings.update(DT, false);
    expect(wings.preparation).toBe(0);
    expect(wings.wings[0]!.blur).toBe(0);
    expect(tip(wings, 0).distanceTo(tip(wingsAfter(0, false), 0))).toBeLessThan(1e-6);
  });
});
