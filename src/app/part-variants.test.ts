import { describe, expect, it } from 'vitest';
import { partFileName, toVariantName, variantsOf } from './part-variants';

describe('part variants', () => {
  it('are read from the file names of their part, the base one first', () => {
    const paths = ['a/humanoid-head.json', 'a/humanoid-head-old-man.json', 'a/humanoid-head-bald.json', 'a/humanoid-torso-vest.json', 'a/tiger.json'];
    expect(variantsOf('head', paths)).toEqual(['', 'bald', 'old-man']);
    expect(variantsOf('legs', paths)).toEqual(['']);
    expect(partFileName('head', 'old-man')).toBe('humanoid-head-old-man');
    expect(partFileName('head', '')).toBe('humanoid-head');
  });

  it('turns a typed name into one a file can carry', () => {
    expect(toVariantName('  Old Man! ')).toBe('old-man');
    expect(toVariantName('../..')).toBe('');
  });
});
