import { describe, expect, it } from 'vitest';
import { readViewLink } from './view-link';

describe('view link', () => {
  it('reads what to show from the address', () => {
    expect(readViewLink('?figure=humanoid&variant=helmet&look=front&distance=0.6&points=off')).toEqual({
      figure: 'humanoid', part: 'head', variant: 'helmet', look: 'front', distance: 0.6, isBare: true,
    });
  });

  it('leaves out what it does not know', () => {
    expect(readViewLink('?figure=horse&look=up')).toEqual({ figure: undefined, part: 'head', variant: '', look: undefined, distance: undefined, isBare: false });
  });
});
