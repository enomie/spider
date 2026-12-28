/** What the body editor can shape: the tiger as one net, and each part of the humanoid. */
import { bindHumanoid, bindTiger, listVariants, loadPartBody, loadTigerBody } from '../app/body-library';
import { HUMANOID_PARTS, partFileName, type HumanoidPart } from '../app/part-variants';
import type { BindSkeleton } from '../core/skeleton/body-fit';
import type { BodyNet } from '../core/skeleton/body-net';

export const FIGURES = ['tiger', 'humanoid'] as const;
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
  return [
    { figure: 'tiger', variant: '', of: 'tiger', bind: tiger, net: tigerNet, saved: tigerNet },
    ...HUMANOID_PARTS.flatMap((part) =>
      listVariants(part).map((variant): Subject => {
        const net = loadPartBody(part, humanoid, variant);
        return { figure: 'humanoid', part, variant, of: partFileName(part, ''), bind: humanoid, net, saved: net };
      }),
    ),
  ];
}
