/** What the side panel holds for a skeleton animal: its proportions, its walk and every joint. */
import type { JointAngles, Proportions } from '../core/skeleton/skeleton';
import { groupOf } from '../shared/skeleton/skeleton-definition';
import { NECK_SEGMENTS } from '../shared/skeleton/tiger';
import { defaultPose, type PoseSettings } from './animal-actor';
import { ANIMAL_DEFINITIONS, type AnimalName } from './animals';
import { t } from './i18n';
import { createSlider, type PanelContent } from './side-panel';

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

/** an animal's own name for a part, if it has one, before the common one */
const segmentName = (animal: AnimalName, name: string): string => {
  const own = `${animal}.segment.${name}`;
  return t(own) === own ? t(`segment.${name}`) : t(own);
};

export function createPosePanel(animal: AnimalName, onChange: (settings: PoseSettings) => void, onReset: () => void) {
  let angles: Record<string, Record<string, number> | undefined> = {};
  let proportions = { ...DEFAULT_PROPORTIONS };
  let { backMotion, runSpeed } = defaultPose(animal);
  const report = () => onChange({ angles: angles as JointAngles, proportions: { ...proportions }, backMotion, runSpeed });

  const slider = (label: string, range: readonly [number, number], value: number, set: (next: number) => void, step?: number) =>
    createSlider({
      label,
      range,
      value,
      step,
      isLive: true,
      onChange: (next) => {
        set(next);
        report();
      },
    });

  return {
    /** what there is to show, in the current language with the current values */
    content(): Pick<PanelContent, 'groups' | 'onReset'> {
      const keys = (Object.keys(DEFAULT_PROPORTIONS) as (keyof Proportions)[]).filter((key) => key !== 'neckSegments' || animal === 'tiger');
      const sizes = keys.map((key) =>
        slider(t(`pose.proportion.${key}`), PROPORTIONS[key], proportions[key], (next) => (proportions = { ...proportions, [key]: next }), key === 'neckSegments' ? 1 : undefined),
      );
      const { segments } = ANIMAL_DEFINITIONS[animal];
      const joints = [...new Set(segments.map((s) => groupOf(s.name)))].flatMap((name) => {
        const joint = segments.find((s) => groupOf(s.name) === name)!.joint;
        if (!joint) return [];
        const rows = AXES.flatMap((axis) => {
          const range = joint[axis];
          if (!range) return [];
          return slider(t(`pose.axis.${axis}`), range, angles[name]?.[axis] ?? 0, (next) => {
            angles[name] = { ...angles[name], [axis]: next };
          });
        });
        return [{ key: `${animal}.${name}`, title: segmentName(animal, name), rows }];
      });
      return {
        groups: [
          { key: 'proportions', title: t('pose.proportions'), rows: sizes },
          {
            key: 'walking',
            title: t('pose.walking'),
            rows: [
              slider(t('pose.backMotion'), BACK_RANGE, backMotion, (next) => (backMotion = next)),
              slider(t('pose.runSpeed'), RUN_RANGE, runSpeed, (next) => (runSpeed = next)),
            ],
          },
          ...joints,
        ],
        onReset: () => {
          angles = {};
          proportions = { ...DEFAULT_PROPORTIONS };
          ({ backMotion, runSpeed } = defaultPose(animal));
          report();
          onReset();
        },
      };
    },
  };
}
