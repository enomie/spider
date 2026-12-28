/** What the body editor can shape: the tiger as one net, and each part of the humanoid. */
import { bindHumanoid, bindTiger, HUMANOID_PARTS, loadPartBody, loadTigerBody, type HumanoidPart } from '../app/body-library';
import type { BindSkeleton } from '../core/skeleton/body-fit';
import type { BodyNet } from '../core/skeleton/body-net';

export const FIGURES = ['tiger', 'humanoid'] as const;
export type Figure = (typeof FIGURES)[number];

export interface Subject {
  figure: Figure;
  /** none where the figure is one net */
  part?: HumanoidPart;
  /** what its body file is named after */
  name: string;
  bind: BindSkeleton;
  net: BodyNet;
  /** the net as last saved or loaded */
  saved: BodyNet;
}

export const subjectName = (figure: Figure, part: HumanoidPart): string => (figure === 'tiger' ? 'tiger' : `humanoid-${part}`);

export function createSubjects(): Subject[] {
  const create = (figure: Figure, bind: BindSkeleton, net: BodyNet, part?: HumanoidPart): Subject => ({
    figure, part, name: subjectName(figure, part ?? 'head'), bind, net, saved: net,
  });
  const tiger = bindTiger();
  const humanoid = bindHumanoid();
  return [
    create('tiger', tiger, loadTigerBody(tiger)),
    ...HUMANOID_PARTS.map((part) => create('humanoid', humanoid, loadPartBody(part, humanoid), part)),
  ];
}
