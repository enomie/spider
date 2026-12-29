import { describe, expect, it } from 'vitest';
import { COCKCHAFER } from '../shared/cockchafer';
import { validateDefinition } from '../shared/creature-definition';
import { PRESETS } from '../shared/presets';
import { createWings } from './wings';

const DT = 1 / 120;
const { pumpTime = 0, caseTime = 0, unfoldTime, spinUpTime } = COCKCHAFER.wingbeat!;
const PREPARATION = pumpTime + caseTime + unfoldTime + spinUpTime;

const wingsAfter = (seconds: number) => {
  const wings = createWings(COCKCHAFER.wings!, COCKCHAFER.wingbeat!, COCKCHAFER.wingCases);
  for (let t = 0; t < seconds - DT / 2; t += DT) wings.update(DT, true);
  return wings;
};
/** how far the left case has swung from closed, radians */
const caseAngle = (wings: ReturnType<typeof createWings>): number => 2 * Math.acos(Math.min(1, Math.abs(wings.cases[0]!.orientation.w)));
const span = (wings: ReturnType<typeof createWings>): number => Math.max(...wings.wings[0]!.points.map((point) => point.x));

describe('cockchafer', () => {
  it('is a valid preset with wing cases', () => {
    expect(validateDefinition(COCKCHAFER)).toEqual([]);
    expect(PRESETS).toContain(COCKCHAFER);
    expect(COCKCHAFER.wingCases).toHaveLength(1);
  });

  it('keeps its folded wings under the closed cases', () => {
    const [shell] = COCKCHAFER.wingCases!;
    for (const point of wingsAfter(0).wings[0]!.points) {
      expect(Math.abs(point.x)).toBeLessThan(shell!.size[0] * 1.05);
      expect(point.z).toBeGreaterThan(shell!.mount[2] - shell!.size[2] * 1.1);
      expect(point.y).toBeLessThan(shell!.mount[1] + shell!.size[1]);
    }
  });

  it('pumps, then opens the cases, then unfolds the wings', () => {
    expect(caseAngle(wingsAfter(pumpTime))).toBeLessThan(0.01);
    const opened = wingsAfter(pumpTime + caseTime);
    expect(caseAngle(opened)).toBeGreaterThan(0.5);
    expect(span(opened)).toBeLessThan(0.45);
    const unfolded = wingsAfter(pumpTime + caseTime + unfoldTime);
    expect(span(unfolded)).toBeGreaterThan(span(opened) * 2);
  });

  it('folds the wings away before it closes the cases', () => {
    const wings = wingsAfter(PREPARATION + 0.1);
    for (let t = 0; t < 3 && caseAngle(wings) > 0.5; t += DT) wings.update(DT, false);
    expect(span(wings)).toBeLessThan(0.45);
    for (let t = 0; t < 3; t += DT) wings.update(DT, false);
    expect(wings.preparation).toBe(0);
    expect(caseAngle(wings)).toBeLessThan(0.01);
  });
});
