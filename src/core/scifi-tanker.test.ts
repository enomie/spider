import { describe, expect, it } from 'vitest';
import { atModelSize, LIVING_SCALE } from '../shared/creature-scale';
import { SCIFI_TANKER, SCIFI_WARRIOR } from '../shared/scifi-bugs';

// its walking is run by the footwork, ragdoll and terrain tests
describe('scifi tanker', () => {
  it('stands far higher than the warrior', () => {
    expect(atModelSize(SCIFI_TANKER).stanceHeight * SCIFI_TANKER.scale!).toBeGreaterThan(2 * atModelSize(SCIFI_WARRIOR).stanceHeight * LIVING_SCALE);
  });
});
