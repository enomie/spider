/** The bones of an animal's left arm, shoulder blade to hand, as the IK core takes them. */
import { ANIMAL_DEFINITIONS, type AnimalName } from '../app/animals';
import type { ArmBones } from '../core/ik';
import { toBones } from '../core/skeleton/living-limbs';
import { buildSkeleton } from '../core/skeleton/skeleton';

export interface ArmChain {
  bones: ArmBones;
}

export function armChain(animal: AnimalName): ArmChain {
  const segments = buildSkeleton(ANIMAL_DEFINITIONS[animal]);
  const of = (part: string) => segments.findIndex((segment) => segment.id === `${part}Left`);
  const [blade, hand] = toBones(segments)(of('shoulderBlade'), of('metacarpus'));
  const [upper, lower] = toBones(segments)(of('upperArm'), of('forearm'));
  return { bones: [blade, upper, lower, hand] };
}
