/** The skeleton animals the demo offers. */
import { CHIMPANZEE } from '../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../shared/skeleton/chimpanzee-motion';
import { GECKO } from '../shared/skeleton/gecko';
import { GECKO_MOTION } from '../shared/skeleton/gecko-motion';
import { HUMANOID } from '../shared/skeleton/humanoid';
import { HUMANOID_ALL_FOURS_MOTION, HUMANOID_ON_ALL_FOURS } from '../shared/skeleton/humanoid-all-fours';
import { HUMANOID_MOTION } from '../shared/skeleton/humanoid-motion';
import type { SkeletonDefinition } from '../shared/skeleton/skeleton-definition';
import { TIGER } from '../shared/skeleton/tiger';
import { TIGER_RUN } from '../shared/skeleton/tiger-gaits';

export const ANIMAL_NAMES = ['tiger', 'gecko', 'chimpanzee', 'humanoid', 'humanoidAllFours'] as const;
export type AnimalName = (typeof ANIMAL_NAMES)[number];

export const ANIMAL_DEFINITIONS: Record<AnimalName, SkeletonDefinition> = {
  tiger: TIGER,
  gecko: GECKO,
  chimpanzee: CHIMPANZEE,
  humanoid: HUMANOID,
  humanoidAllFours: HUMANOID_ON_ALL_FOURS,
};

/** meters per second a sprint gets to unless set otherwise; the gecko's in the magnified world it moves in */
export const RUN_SPEEDS: Record<AnimalName, number> = {
  tiger: TIGER_RUN.speed,
  gecko: GECKO_MOTION.run.speed,
  chimpanzee: CHIMPANZEE_MOTION.run.speed,
  humanoid: HUMANOID_MOTION.run.speed,
  humanoidAllFours: HUMANOID_ALL_FOURS_MOTION.run.speed,
};

export const isAnimalName = (id: string): id is AnimalName => (ANIMAL_NAMES as readonly string[]).includes(id);
