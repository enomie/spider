import { describe, expect, it } from 'vitest';
import { PRESETS } from '../shared/presets';
import { GAIT_KEYS, MOVEMENT_KEYS, rangesFor } from './creature-panel';

describe('creature panel', () => {
  it.each(PRESETS.map((preset) => [preset.id, preset] as const))('has sliders that reach every value of %s', (_id, preset) => {
    const values: [keyof ReturnType<typeof rangesFor>, number][] = [
      ['bodyNodes', preset.body.length],
      ['stanceHeight', preset.stanceHeight],
      ...GAIT_KEYS.map((key) => [key, preset.gait[key]] as [keyof ReturnType<typeof rangesFor>, number]),
      ...MOVEMENT_KEYS.map((key) => [key, preset.movement[key]] as [keyof ReturnType<typeof rangesFor>, number]),
      ...preset.legs.flatMap((leg) => [
        ['reach', leg.reach] as [keyof ReturnType<typeof rangesFor>, number],
        ...leg.segments.map((segment) => ['length', segment.length] as [keyof ReturnType<typeof rangesFor>, number]),
      ]),
    ];
    const ranges = rangesFor(preset);
    const outside = values.filter(([key, value]) => value < ranges[key][0] || value > ranges[key][1]);
    expect(outside).toEqual([]);
  });
});
