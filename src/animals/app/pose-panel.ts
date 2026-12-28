/** Sliders for the proportions and for every joint of a skeleton. */
import { t } from '../../app/i18n';
import type { JointAngles, Proportions } from '../core/skeleton';
import { groupOf, type SkeletonDefinition } from '../shared/skeleton-definition';
import { NECK_SEGMENTS } from '../shared/tiger';
import { TIGER_RUN } from '../shared/tiger-gaits';

const AXES = ['bend', 'twist', 'side', 'slide'] as const;
const PROPORTIONS = {
  size: [0.6, 1.4],
  legs: [0.6, 1.4],
  trunk: [0.6, 1.4],
  neck: [0.6, 4],
  neckSegments: [1, 7],
} as const;
const DEFAULT_PROPORTIONS: Required<Proportions> = { size: 1, legs: 1, trunk: 1, neck: 1, neckSegments: NECK_SEGMENTS };
/** from a stiff back to an exaggerated one */
const BACK_RANGE = [0, 2] as const;
/** meters per second with Shift: from walking to the fastest gallop */
const RUN_RANGE = [1.1, 6] as const;


export const ANIMALS = ['tiger', 'gecko', 'chimpanzee', 'humanoid'] as const;
export type AnimalName = (typeof ANIMALS)[number];

/** the animal the panel speaks of */
export interface PanelAnimal {
  name: AnimalName;
  definition: SkeletonDefinition;
  /** whether there is anything to set about how it walks */
  isWalking: boolean;
  hasDebug: boolean;
  hasNeckSegments: boolean;
}

export function createPosePanel(
  host: HTMLElement,
  first: PanelAnimal,
  onPick: (name: AnimalName) => PanelAnimal,
  onChange: (angles: JointAngles, proportions: Proportions, backMotion: number, runSpeed: number) => void,
  onDebug: () => void,
) {
  const root = document.createElement('div');
  root.className = 'pose-panel';
  host.append(root);
  let animal = first;
  let angles: Record<string, Record<string, number> | undefined> = {};
  let proportions = { ...DEFAULT_PROPORTIONS };
  let backMotion = 1;
  let runSpeed: number = TIGER_RUN.speed;
  const open = new Set<string>();

  const slider = (
    label: string,
    [min, max]: readonly [number, number],
    value: number,
    set: (next: number) => void,
    step = 'any',
  ) => {
    const row = document.createElement('label');
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: String(min), max: String(max), step });
    input.value = String(value);
    input.addEventListener('input', () => {
      set(Number(input.value));
      onChange(angles, proportions, backMotion, runSpeed);
    });
    row.append(Object.assign(document.createElement('span'), { textContent: label }), input);
    return row;
  };
  const group = (key: string, rows: HTMLElement[]) => {
    const details = document.createElement('details');
    details.open = open.has(key);
    details.addEventListener('toggle', () => (details.open ? open.add(key) : open.delete(key)));
    details.append(Object.assign(document.createElement('summary'), { textContent: t(key) }), ...rows);
    return details;
  };

  /** an animal's own name for a part, if it has one, before the common one */
  const segmentKey = (name: string): string => {
    const own = `${animal.name}.segment.${name}`;
    return t(own) === own ? `tiger.segment.${name}` : own;
  };

  /** builds the panel in the current language with the current values */
  const relabel = (): void => {
    const { definition } = animal;
    const keys = (Object.keys(proportions) as (keyof Proportions)[]).filter((key) => key !== 'neckSegments' || animal.hasNeckSegments);
    const picks = ANIMALS.map((name) => {
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.textContent = t(`animals.${name}`);
      pick.setAttribute('aria-pressed', String(name === animal.name));
      pick.addEventListener('click', () => {
        pick.blur();
        if (name === animal.name) return;
        angles = {};
        proportions = { ...DEFAULT_PROPORTIONS };
        animal = onPick(name);
        relabel();
      });
      return pick;
    });
    const sizes = keys.map((key) =>
      slider(
        t(`tiger.proportion.${key}`),
        PROPORTIONS[key],
        proportions[key],
        (next) => {
          proportions = { ...proportions, [key]: next };
        },
        key === 'neckSegments' ? '1' : 'any',
      ),
    );
    const joints = new Map<string, HTMLElement[]>();
    for (const name of new Set(definition.segments.map((s) => groupOf(s.name)))) {
      const members = definition.segments.filter((s) => groupOf(s.name) === name);
      const joint = members[0]!.joint;
      if (!joint) continue;
      const rows = AXES.flatMap((axis) => {
        const range = joint[axis];
        if (!range) return [];
        return slider(t(`tiger.axis.${axis}`), range, angles[name]?.[axis] ?? 0, (next) => {
          angles[name] = { ...angles[name], [axis]: next };
        });
      });
      joints.set(name, rows);
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = t('tiger.reset');
    reset.addEventListener('click', () => {
      angles = {};
      proportions = { ...DEFAULT_PROPORTIONS };
      backMotion = 1;
      runSpeed = TIGER_RUN.speed;
      relabel();
      onChange(angles, proportions, backMotion, runSpeed);
    });
    const debug = document.createElement('button');
    debug.type = 'button';
    debug.textContent = t('tiger.debugView');
    debug.addEventListener('click', () => {
      debug.blur();
      onDebug();
    });
    root.replaceChildren(
      ...picks,
      ...(animal.hasDebug ? [debug] : []),
      group('tiger.proportions', sizes),
      ...(animal.isWalking
        ? [
            group('tiger.walking', [
              slider(t('tiger.backMotion'), BACK_RANGE, backMotion, (next) => (backMotion = next)),
              slider(t('tiger.runSpeed'), RUN_RANGE, runSpeed, (next) => (runSpeed = next)),
            ]),
          ]
        : []),
      ...[...joints].map(([name, rows]) => group(segmentKey(name), rows)),
      reset,
    );
  };
  relabel();

  return { relabel, toggle: (): void => void (root.hidden = !root.hidden) };
}
