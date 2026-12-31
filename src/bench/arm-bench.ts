/** The bones of an animal's left arm, shoulder blade to hand, as the IK core takes them. */
import { ANIMAL_DEFINITIONS, type AnimalName } from '../app/animals';
import type { ArmBones } from '../core/ik';
import { toArmBones } from '../core/skeleton/living-limbs';
import { buildSkeleton } from '../core/skeleton/skeleton';

export interface ArmChain {
  bones: ArmBones;
}

export function armChain(animal: AnimalName): ArmChain {
  const segments = buildSkeleton(ANIMAL_DEFINITIONS[animal]);
  const of = (part: string) => segments.findIndex((segment) => segment.id === `${part}Left`);
  return { bones: toArmBones(segments)(of('shoulderBlade'), of('upperArm'), of('forearm'), of('metacarpus')) };
}
