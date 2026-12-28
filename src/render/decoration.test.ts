import { describe, expect, it } from 'vitest';
import { decorationKey } from './decoration';

const mottling = { dark: 0x000000, light: 0xffffff };

describe('parts that may share a material', () => {
  it('keeps body and segment apart, as their coats are drawn differently even without a marking', () => {
    expect(decorationKey({ shape: 'body', mottling })).not.toBe(decorationKey({ shape: 'segment', mottling }));
  });
});
