/** What the body editor can shape: the animals as one net each, and each part of the humanoid. */
import { bindChimpanzee, bindGecko, bindHumanoid, bindTiger, listVariants, loadChimpanzeeBody, loadGeckoBody, loadPartBody, loadTigerBody } from '../app/body-library';
import { HUMANOID_PARTS, partFileName, type HumanoidPart } from '../app/part-variants';
import type { BindSkeleton } from '../core/skeleton/body-fit';
import type { BodyNet } from '../shared/skeleton/body-net-types';

export const FIGURES = ['tiger', 'gecko', 'chimpanzee', 'humanoid'] as const;
export type Figure = (typeof FIGURES)[number];

export interface Subject {
  figure: Figure;
  /** none where the figure is one net */
  part?: HumanoidPart;
  /** of a part; empty is the base one */
  variant: string;
  /** what its body file says it is the body of */
  of: string;
  bind: BindSkeleton;
  net: BodyNet;
  /** the net as last saved or loaded */
  saved: BodyNet;
}

export function createSubjects(): Subject[] {
  const tiger = bindTiger();
  const humanoid = bindHumanoid();
  const tigerNet = loadTigerBody(tiger);
  const gecko = bindGecko();
  const geckoNet = loadGeckoBody(gecko);
  const chimpanzee = bindChimpanzee();
  const chimpanzeeNet = loadChimpanzeeBody(chimpanzee);
  return [
    { figure: 'tiger', variant: '', of: 'tiger', bind: tiger, net: tigerNet, saved: tigerNet },
    { figure: 'gecko', variant: '', of: 'gecko', bind: gecko, net: geckoNet, saved: geckoNet },
    { figure: 'chimpanzee', variant: '', of: 'chimpanzee', bind: chimpanzee, net: chimpanzeeNet, saved: chimpanzeeNet },
    ...HUMANOID_PARTS.flatMap((part) =>
      listVariants(part).map((variant): Subject => {
        const net = loadPartBody(part, humanoid, variant);
        return { figure: 'humanoid', part, variant, of: partFileName(part, ''), bind: humanoid, net, saved: net };
      }),
    ),
  ];
}
