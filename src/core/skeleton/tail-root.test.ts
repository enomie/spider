import { describe, expect, it } from 'vitest';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { GECKO } from '../../shared/skeleton/gecko';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { TIGER } from '../../shared/skeleton/tiger';

/** how far the rear end of the pelvis may stick out behind the hip joints, in thigh thicknesses */
const MAX_BEHIND = 0.26;

describe.each([['tiger', TIGER], ['gecko', GECKO], ['chimpanzee', CHIMPANZEE], ['humanoid', HUMANOID]] as const)('tail root of the %s', (_name, animal) => {
  const find = (name: string) => animal.segments.find((s) => s.name === name)!;

  it('sits between the buttocks', () => {
    const behind = find('thigh').at * find('pelvis').length;
    expect(behind).toBeLessThanOrEqual(MAX_BEHIND * find('thigh').thickness[0]);
  });
});
