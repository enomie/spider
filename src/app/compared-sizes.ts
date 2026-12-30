/**
 * How much larger than life each backboned animal is in the locomotion test, so that they can be compared: gecko and tiger
 * about 2 m from nose to tail, chimpanzee and human about 2 m stretched out.
 */
import type { AnimalName } from './animals';

export const COMPARED_SIZES: Record<AnimalName, number> = { gecko: 6, tiger: 0.85, chimpanzee: 1.5, humanoid: 1.2, humanoidAllFours: 1.2 };
