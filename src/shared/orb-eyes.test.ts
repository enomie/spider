import { describe, expect, it } from 'vitest';
import { PRESETS } from './presets';

describe('orb eyes', () => {
  it('gives the SciFi spiders the colors of the fruit trees', () => {
    const colors = Object.fromEntries(PRESETS.flatMap(({ id, eyeOrb }) => (eyeOrb === undefined ? [] : [[id, eyeOrb]])));
    expect(colors).toEqual({ scifiWarrior: 0xb0486e, scifiHarvestman: 0xe6d6a6, scifiTanker: 0x5b86d6 });
  });
});
