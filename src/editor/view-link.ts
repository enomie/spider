/** What an address of the body editor asks for: `?figure=humanoid&variant=helmet&look=front`. */
import { HUMANOID_PARTS, type HumanoidPart } from '../app/part-variants';
import { FIGURES, type Figure } from './subjects';

/** where each look puts the camera, seen from the figure */
export const LOOKS = {
  front: [0, 0.05, 1],
  quarter: [0.7, 0.15, 0.7],
  side: [1, 0.05, 0],
  back: [0, 0.15, -1],
} as const;

export interface ViewLink {
  figure?: Figure;
  part: HumanoidPart;
  variant: string;
  look?: keyof typeof LOOKS;
  /** of the camera from what it looks at, meters */
  distance?: number;
  /** without the point handles */
  isBare: boolean;
}

export function readViewLink(search: string): ViewLink {
  const query = new URLSearchParams(search);
  const oneOf = <T extends string>(name: string, all: readonly T[]): T | undefined => all.find((value) => value === query.get(name));
  const distance = Number(query.get('distance'));
  return {
    figure: oneOf('figure', FIGURES),
    part: oneOf('part', HUMANOID_PARTS) ?? 'head',
    variant: query.get('variant') ?? '',
    look: oneOf('look', Object.keys(LOOKS) as (keyof typeof LOOKS)[]),
    distance: distance > 0 ? distance : undefined,
    isBare: query.get('points') === 'off',
  };
}
