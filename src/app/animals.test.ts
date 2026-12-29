import { describe, expect, it } from 'vitest';
import { CHIMPANZEE_MOTION } from '../shared/skeleton/chimpanzee-motion';
import { GECKO_MOTION } from '../shared/skeleton/gecko-motion';
import { HUMANOID_MOTION } from '../shared/skeleton/humanoid-motion';
import { TIGER_RUN } from '../shared/skeleton/tiger-gaits';
import { RUN_SPEEDS } from './animals';

describe('animals', () => {
  it('each sprint at their own speed unless set otherwise', () => {
    expect(RUN_SPEEDS).toEqual({
      tiger: TIGER_RUN.speed,
      gecko: GECKO_MOTION.run.speed,
      chimpanzee: CHIMPANZEE_MOTION.run.speed,
      humanoid: HUMANOID_MOTION.run.speed,
    });
  });
});
