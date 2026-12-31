/** What the side panel holds for a skeleton animal: its proportions, its walk and every joint. */
import type { Proportions } from '../core/skeleton/skeleton';
import { groupOf } from '../shared/skeleton/skeleton-definition';
import { GAIT_DIFFERENCES, mixGaitStyle, type GaitStyleName } from '../shared/skeleton/gait-style';
import { NECK_SEGMENTS } from '../shared/skeleton/tiger';
import { defaultPose, type PoseSettings } from './animal-actor';
import { ANIMAL_DEFINITIONS, type AnimalName } from './animals';
import { t } from './i18n';
import { createSlider, type PanelContent } from './side-panel';
import type { JointAngles } from '../shared/skeleton/segment-types';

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
/** what of the gait style of an upright walker has a slider: how strong each wave is, and how far the arms hang out */
/** 0 the neutral walk, 1 the style as meant */
const STYLE_RANGE = [0, 1.5] as const;
const STYLE_NAMES = Object.keys(GAIT_DIFFERENCES) as GaitStyleName[];
const NO_STYLE = Object.fromEntries(STYLE_NAMES.map((name) => [name, 0])) as Record<GaitStyleName, number>;
const GAIT_SLIDERS = [
  ['pelvisTurn', 'amplitude', [0, 20]],
  ['pelvisRoll', 'amplitude', [0, 15]],
  ['chestTurn', 'amplitude', [0, 20]],
  ['chestRoll', 'amplitude', [0, 12]],
  ['weightShift', 'amplitude', [0, 0.08]],
  ['hipDip', 'amplitude', [0, 0.04]],
  ['armSwing', 'amplitude', [0, 50]],
  ['armAway', 'offset', [0, 25]],
] as const;
const STEP_SLIDERS = [
  ['width', [0, 1]],
  ['toeOut', [0, 25]],
] as const;

/** an animal's own name for a part, if it has one, before the common one */
const segmentName = (animal: AnimalName, name: string): string => {
  const own = `${animal}.segment.${name}`;
  return t(own) === own ? t(`segment.${name}`) : t(own);
};

export function createPosePanel(animal: AnimalName, onChange: (settings: PoseSettings) => void, onReset: () => void) {
  let angles: Record<string, Record<string, number> | undefined> = {};
  let proportions = { ...DEFAULT_PROPORTIONS };
  let { backMotion, runSpeed, gaitStyle } = defaultPose(animal);
  /** how much of each style is added to the walk the sliders below set */
  let weights = { ...NO_STYLE };
  const mixed = () => mixGaitStyle(gaitStyle, STYLE_NAMES.map((name) => [GAIT_DIFFERENCES[name], weights[name]]));
  const report = () => onChange({ angles: angles as JointAngles, proportions: { ...proportions }, backMotion, runSpeed, gaitStyle: mixed() });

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
      const styles = STYLE_NAMES.map((name) =>
        slider(t(`pose.style.${name}`), STYLE_RANGE, weights[name], (next) => (weights = { ...weights, [name]: next })),
      );
      const waves = GAIT_SLIDERS.map(([name, field, range]) =>
        slider(t(`pose.gait.${name}`), range, gaitStyle.channels[name][field], (next) => {
          const channel = { ...gaitStyle.channels[name], [field]: next };
          gaitStyle = { ...gaitStyle, channels: { ...gaitStyle.channels, [name]: channel } };
        }),
      );
      const steps = STEP_SLIDERS.map(([name, range]) =>
        slider(t(`pose.gait.${name}`), range, gaitStyle.steps[name], (next) => (gaitStyle = { ...gaitStyle, steps: { ...gaitStyle.steps, [name]: next } })),
      );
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
          { key: 'gaitStyle', title: t('pose.gaitStyle'), rows: [...styles, ...waves, ...steps] },
          ...joints,
        ],
        onReset: () => {
          angles = {};
          proportions = { ...DEFAULT_PROPORTIONS };
          ({ backMotion, runSpeed, gaitStyle } = defaultPose(animal));
          weights = { ...NO_STYLE };
          report();
          onReset();
        },
      };
    },
  };
}
