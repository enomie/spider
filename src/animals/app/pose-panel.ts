/** Sliders for the proportions and for every joint of a skeleton. */
import { t } from '../../app/i18n';
import type { JointAngles, Proportions } from '../core/skeleton';
import type { SkeletonDefinition } from '../shared/skeleton-definition';
import { TIGER_RUN } from '../shared/tiger-gaits';

const AXES = ['bend', 'twist', 'side', 'slide'] as const;
const PROPORTION_RANGE = [0.6, 1.4] as const;
/** from a stiff back to an exaggerated one */
const BACK_RANGE = [0, 2] as const;
/** meters per second with Shift: from walking to the fastest gallop */
const RUN_RANGE = [1.1, 6] as const;

/** tail segments share one group of sliders */
const groupOf = (name: string) => name.replace(/\d+$/, '');

export function createPosePanel(
  host: HTMLElement,
  definition: SkeletonDefinition,
  onChange: (angles: JointAngles, proportions: Proportions, backMotion: number, runSpeed: number) => void,
) {
  const root = document.createElement('div');
  root.className = 'pose-panel';
  host.append(root);
  let angles: Record<string, Record<string, number> | undefined> = {};
  let proportions: Proportions = { size: 1, legs: 1, trunk: 1 };
  let backMotion = 1;
  let runSpeed: number = TIGER_RUN.speed;
  const open = new Set<string>();

  const slider = (label: string, [min, max]: readonly [number, number], value: number, set: (next: number) => void) => {
    const row = document.createElement('label');
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: String(min), max: String(max), step: 'any' });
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

  /** builds the panel in the current language with the current values */
  const relabel = (): void => {
    const sizes = (Object.keys(proportions) as (keyof Proportions)[]).map((key) =>
      slider(t(`tiger.proportion.${key}`), PROPORTION_RANGE, proportions[key], (next) => {
        proportions = { ...proportions, [key]: next };
      }),
    );
    const joints = new Map<string, HTMLElement[]>();
    for (const name of new Set(definition.segments.map((s) => groupOf(s.name)))) {
      const members = definition.segments.filter((s) => groupOf(s.name) === name);
      const joint = members[0]!.joint;
      if (!joint) continue;
      const rows = AXES.flatMap((axis) => {
        const range = joint[axis];
        if (!range) return [];
        return slider(t(`tiger.axis.${axis}`), range, angles[members[0]!.name]?.[axis] ?? 0, (next) => {
          for (const member of members) angles[member.name] = { ...angles[member.name], [axis]: next };
        });
      });
      joints.set(name, rows);
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = t('tiger.reset');
    reset.addEventListener('click', () => {
      angles = {};
      proportions = { size: 1, legs: 1, trunk: 1 };
      backMotion = 1;
      runSpeed = TIGER_RUN.speed;
      relabel();
      onChange(angles, proportions, backMotion, runSpeed);
    });
    root.replaceChildren(
      group('tiger.proportions', sizes),
      group('tiger.walking', [
        slider(t('tiger.backMotion'), BACK_RANGE, backMotion, (next) => (backMotion = next)),
        slider(t('tiger.runSpeed'), RUN_RANGE, runSpeed, (next) => (runSpeed = next)),
      ]),
      ...[...joints].map(([name, rows]) => group(`tiger.segment.${name}`, rows)),
      reset,
    );
  };
  relabel();

  return { relabel, toggle: (): void => void (root.hidden = !root.hidden) };
}
