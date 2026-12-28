/** What the side panel holds for a creature of the kit; every change is reported as a new definition. */
import type { CreatureDefinition } from '../core';
import * as edit from '../shared/creature-edit';
import { t } from './i18n';
import { createSelect, createSlider, type PanelContent } from './side-panel';

type Range = readonly [min: number, max: number, step: number];

/** angles, counts and shares: the same for every creature */
const FIXED = {
  bodyNodes: [edit.LIMITS.bodyNodes.min, edit.LIMITS.bodyNodes.max, 1],
  bend: [edit.LIMITS.bend.min, edit.LIMITS.bend.max, 1],
  pairsOnNode: [edit.LIMITS.pairsPerNode.min, edit.LIMITS.pairsPerNode.max, 1],
  segments: [edit.LIMITS.segments.min, edit.LIMITS.segments.max, 1],
  heading: [edit.LIMITS.angle.min, edit.LIMITS.angle.max, 1],
  angle: [edit.LIMITS.angle.min, edit.LIMITS.angle.max, 1],
  swingFraction: [0.05, 0.95, 0.01],
  chargeTime: [0.1, 4, 0.1],
} as const satisfies Record<string, Range>;

export const GAIT_KEYS = ['swingFraction', 'maxStride', 'sprintStride', 'stepHeight', 'sprintStepHeight', 'minCadence'] as const;
export const MOVEMENT_KEYS = ['speed', 'sprintSpeed', 'acceleration', 'turnRate', 'jumpSpeed', 'sprintJumpSpeed', 'chargeTime'] as const;
const ANGLE_KEYS = ['min', 'max', 'rest'] as const;

/** how far the sliders of lengths and speeds reach beyond the largest such value of the preset */
const HEADROOM = 2.5;

/** what the sliders reach for this preset; lengths and speeds differ a lot from the smallest creature to the largest */
export function rangesFor({ body, legs, stanceHeight, gait, movement }: CreatureDefinition) {
  const upTo = (...values: number[]): Range => {
    const max = Math.max(...values) * HEADROOM;
    const step = max > 20 ? 0.1 : 0.01;
    return [step, Math.ceil(max / step) * step, step];
  };
  return {
    ...FIXED,
    bodyNodes: [FIXED.bodyNodes[0], Math.max(FIXED.bodyNodes[1], body.length), 1] as Range,
    stanceHeight: upTo(stanceHeight),
    reach: upTo(...legs.map((leg) => leg.reach)),
    length: upTo(...legs.flatMap((leg) => leg.segments.map((segment) => segment.length))),
    maxStride: upTo(gait.maxStride, gait.sprintStride),
    sprintStride: upTo(gait.maxStride, gait.sprintStride),
    stepHeight: upTo(gait.stepHeight, gait.sprintStepHeight),
    sprintStepHeight: upTo(gait.stepHeight, gait.sprintStepHeight),
    minCadence: upTo(gait.minCadence),
    speed: upTo(movement.speed, movement.sprintSpeed),
    sprintSpeed: upTo(movement.speed, movement.sprintSpeed),
    acceleration: upTo(movement.acceleration),
    turnRate: upTo(movement.turnRate),
    jumpSpeed: upTo(movement.jumpSpeed, movement.sprintJumpSpeed),
    sprintJumpSpeed: upTo(movement.jumpSpeed, movement.sprintJumpSpeed),
  };
}

const slider = (label: string, [min, max, step]: Range, value: number, onChange: (value: number) => void) =>
  createSlider({ label: t(label), range: [min, max], step, value, onChange });

export function createCreaturePanel(preset: CreatureDefinition, onChange: (definition: CreatureDefinition) => void, onRender: () => void) {
  let definition = preset;
  let pair: edit.PairSelection = 'all';
  let node = 0;
  const ranges = rangesFor(preset);

  const apply = (next: CreatureDefinition): void => {
    definition = next;
    onChange(definition);
    onRender();
  };

  return {
    /** what there is to show, in the current language with the current values */
    content(): Pick<PanelContent, 'groups' | 'onReset'> {
      node = Math.min(node, definition.body.length - 1);
      if (pair !== 'all' && pair >= definition.legs.length) pair = 'all';
      const shown = definition.legs[pair === 'all' ? 0 : pair]!;
      const nodeOptions = definition.body.map((_, i) => [String(i), String(i + 1)] as const);
      const pairOptions = [
        ['all', t('panel.allPairs')] as const,
        ...definition.legs.map((leg, i) => [String(i), `${i + 1} (${t('panel.node')} ${leg.bodyNode + 1})`] as const),
      ];

      const body = [
        slider('panel.bodyNodes', ranges.bodyNodes, definition.body.length, (v) => apply(edit.setBodyCount(definition, v))),
        slider('panel.bend', ranges.bend, definition.body[1]?.bend ?? 0, (v) => apply(edit.setBend(definition, v))),
        slider('panel.stanceHeight', ranges.stanceHeight, definition.stanceHeight, (v) => apply(edit.setStanceHeight(definition, v))),
        createSelect(t('panel.node'), nodeOptions, String(node), (v) => {
          node = Number(v);
          onRender();
        }),
        slider('panel.pairsOnNode', ranges.pairsOnNode, edit.pairsOnNode(definition, node), (v) => apply(edit.setPairsOnNode(definition, node, v))),
      ];
      const legs = [
        createSelect(t('panel.pair'), pairOptions, String(pair), (v) => {
          pair = v === 'all' ? 'all' : Number(v);
          onRender();
        }),
        slider('panel.segments', ranges.segments, shown.segments.length, (v) => apply(edit.setSegmentCount(definition, pair, v))),
        slider('panel.heading', ranges.heading, shown.heading, (v) => apply(edit.setLeg(definition, pair, { heading: v }))),
        slider('panel.reach', ranges.reach, shown.reach, (v) => apply(edit.setLeg(definition, pair, { reach: v }))),
      ];
      const segments = shown.segments.map((segment, i) => {
        const change = (next: edit.SegmentChange) => apply(edit.setSegment(definition, pair, i, next));
        return {
          key: `segment.${i}`,
          title: `${t('panel.legSegment')} ${i + 1}`,
          rows: [
            createSelect(t('panel.axis'), [['yaw', t('panel.yaw')], ['pitch', t('panel.pitch')]], segment.joint.axis, (v) =>
              change({ axis: v === 'yaw' ? 'yaw' : 'pitch' }),
            ),
            slider('panel.length', ranges.length, segment.length, (v) => change({ length: v })),
            ...ANGLE_KEYS.map((key) => slider(`panel.${key}`, ranges.angle, segment.joint[key], (v) => change({ [key]: v }))),
          ],
        };
      });
      return {
        groups: [
          { key: 'body', title: t('panel.body'), rows: body },
          { key: 'legs', title: t('panel.legs'), rows: legs },
          ...segments,
          {
            key: 'gait',
            title: t('panel.gait'),
            rows: GAIT_KEYS.map((key) => slider(`panel.${key}`, ranges[key], definition.gait[key], (v) => apply(edit.setGait(definition, key, v)))),
          },
          {
            key: 'movement',
            title: t('panel.movement'),
            rows: MOVEMENT_KEYS.map((key) =>
              slider(`panel.${key}`, ranges[key], definition.movement[key], (v) => apply(edit.setMovement(definition, key, v))),
            ),
          },
        ],
        onReset: () => apply(preset),
      };
    },
  };
}
