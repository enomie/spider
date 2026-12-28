/** The skeleton animals the demo offers. */
import { CHIMPANZEE } from '../shared/skeleton/chimpanzee';
import { GECKO } from '../shared/skeleton/gecko';
import { HUMANOID } from '../shared/skeleton/humanoid';
import type { SkeletonDefinition } from '../shared/skeleton/skeleton-definition';
import { TIGER } from '../shared/skeleton/tiger';

export const ANIMAL_NAMES = ['tiger', 'gecko', 'chimpanzee', 'humanoid'] as const;
export type AnimalName = (typeof ANIMAL_NAMES)[number];

export const ANIMAL_DEFINITIONS: Record<AnimalName, SkeletonDefinition> = {
  tiger: TIGER,
  gecko: GECKO,
  chimpanzee: CHIMPANZEE,
  humanoid: HUMANOID,
};

export const isAnimalName = (id: string): id is AnimalName => (ANIMAL_NAMES as readonly string[]).includes(id);
