/**
 * The animals as the tests and benches run them: every one, and the human once more on all fours, its other stance, so
 * both are measured.
 */
import { createWalker, type BuiltWalker, type WalkerOptions } from '../app/animal-walkers';
import { ANIMAL_NAMES, type AnimalName } from '../app/animals';

export const HUMAN_ON_ALL_FOURS = 'humanoid:all-fours';

export type TestAnimal = AnimalName | typeof HUMAN_ON_ALL_FOURS;

export const TEST_ANIMALS: readonly TestAnimal[] = [...ANIMAL_NAMES, HUMAN_ON_ALL_FOURS];

export const createTestWalker = (name: TestAnimal, options: WalkerOptions): BuiltWalker =>
  (name === HUMAN_ON_ALL_FOURS ? createWalker('humanoid', { ...options, isOnAllFours: true }) : createWalker(name, options));
