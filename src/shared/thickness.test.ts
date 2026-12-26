import { describe, expect, it } from 'vitest';
import { nodeThicknesses, validateDefinition } from './creature-definition';
import { setSegmentCount } from './creature-edit';
import { PRESETS, WOLF_SPIDER } from './presets';

const segments = WOLF_SPIDER.legs[0]!.segments;

describe('node thicknesses', () => {
  it('takes each node from the segment starting there, and the last from the tip thickness', () => {
    expect(nodeThicknesses({ segments, tipThickness: 0.001 })).toEqual([...segments.map((s) => s.thickness), 0.001]);
  });

  it('tapers the last segment when no tip thickness is named', () => {
    const thicknesses = nodeThicknesses({ segments });
    expect(thicknesses).toHaveLength(segments.length + 1);
    expect(thicknesses.at(-1)).toBeLessThan(thicknesses.at(-2)!);
  });

  it('never widens a preset leg toward the foot', () => {
    for (const leg of PRESETS.flatMap((preset) => preset.legs)) {
      const thicknesses = nodeThicknesses(leg);
      expect(thicknesses).toEqual([...thicknesses].sort((a, b) => b - a));
    }
  });

  it('tapers palps and antennae all the way to a fine tip', () => {
    const feelers = PRESETS.flatMap((preset) => preset.appendages ?? []).filter(({ tip }) => tip === 'palp' || tip === 'antenna');
    for (const feeler of feelers) {
      const thicknesses = nodeThicknesses(feeler);
      for (let i = 1; i < thicknesses.length; i++) expect(thicknesses[i]).toBeLessThan(thicknesses[i - 1]!);
      expect(thicknesses.at(-1)).toBeLessThan(thicknesses[0]! / 3);
    }
  });

  it('keeps tapering through a segment added in the editor', () => {
    for (const leg of setSegmentCount(WOLF_SPIDER, 'all', segments.length + 2).legs) {
      const thicknesses = nodeThicknesses(leg);
      for (let i = 1; i < thicknesses.length; i++) expect(thicknesses[i]).toBeLessThan(thicknesses[i - 1]!);
    }
  });

  it('reports a thickness that is not positive', () => {
    const legs = [{ ...WOLF_SPIDER.legs[0]!, tipThickness: 0 }];
    expect(validateDefinition({ ...WOLF_SPIDER, legs })).toContain('leg pair 0: thickness must be positive');
  });
});
