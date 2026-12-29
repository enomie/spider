/** The fur and marking of each furry animal, on top of the triangle colors of its body net. */
import type { Segment } from '../../core/skeleton/skeleton';
import type { BodyColor } from './body-palette';

type SegmentInfo = Segment['definition'];
/** rings lie around limbs and tail, bands run over the rest */
export type StripeKind = 'band' | 'ring';

export interface AnimalCoat {
  /** length of the hairs there, meters; 0 = bare skin */
  hairLength(color: BodyColor, segment: SegmentInfo): number;
  /** black stripes drawn there; left out = none */
  stripeKind?(color: BodyColor, segment: SegmentInfo): StripeKind | undefined;
  /** single hairs take these tones; left out = all alike */
  grizzle?: { dark: number; light: number };
}

const DIGIT = /Digit|Tips|thumb|Thumb/;

const TIGER_HAIR = { body: 0.022, face: 0.01, short: 0.007 };
const TIGER: AnimalCoat = {
  hairLength(color, { name }) {
    if (color === 'pink') return 0;
    if (name === 'ear' || DIGIT.test(name)) return TIGER_HAIR.short;
    return name === 'skull' || name === 'lowerJaw' ? TIGER_HAIR.face : TIGER_HAIR.body;
  },
  stripeKind(color, { name, part }) {
    if (color !== 'orange' || name === 'skull' || DIGIT.test(name)) return undefined;
    return part === 'leg' ? 'ring' : 'band';
  },
};

const CHIMPANZEE_HAIR = { body: 0.035, head: 0.018 };
const CHIMPANZEE: AnimalCoat = {
  // face, ears, hands and feet are painted in skin tones
  hairLength: (color, { part }) => (color === 'brown' || color === 'charcoal' ? 0 : part === 'head' ? CHIMPANZEE_HAIR.head : CHIMPANZEE_HAIR.body),
  grizzle: { dark: 0x0d0a08, light: 0x5a4c42 },
};

export const ANIMAL_COATS = { tiger: TIGER, chimpanzee: CHIMPANZEE } as const;
