import type { CreatureDefinition } from '../core';
import * as edit from '../shared/creature-edit';
import { t } from './i18n';

const GAIT_KEYS = ['swingFraction', 'maxStride', 'sprintStride', 'stepHeight', 'sprintStepHeight', 'minCadence'] as const;
const MOVEMENT_KEYS = ['speed', 'sprintSpeed', 'acceleration', 'turnRate', 'jumpSpeed', 'sprintJumpSpeed', 'chargeTime'] as const;
const SEGMENT_KEYS = ['length', 'min', 'max', 'rest'] as const;

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (Node | string)[]) => {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
};

function numberInput(value: number, step: number, onChange: (value: number) => void): HTMLInputElement {
  const input = element('input');
  input.type = 'number';
  input.step = String(step);
  input.value = String(Math.round(value * 1000) / 1000);
  input.addEventListener('change', () => {
    const next = input.valueAsNumber;
    if (Number.isFinite(next)) onChange(next);
  });
  return input;
}

function selectInput(
  options: readonly (readonly [value: string, label: string])[],
  value: string,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const select = element('select');
  for (const [option, label] of options) select.add(new Option(label, option));
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

const row = (label: string, control: HTMLElement) => element('label', element('span', t(label)), control);
const section = (title: string, ...children: Node[]) =>
  element('fieldset', element('legend', t(title)), ...children);

/** Editor for the current definition; every change is reported as a new definition. */
export function createCreaturePanel(host: HTMLElement, onChange: (definition: CreatureDefinition) => void) {
  let preset: CreatureDefinition;
  let definition: CreatureDefinition;
  let pair: edit.PairSelection = 'all';
  let node = 0;

  const content = element('div');
  const summary = element('summary', t('panel.title'));
  const details = element('details', summary, content);
  host.append(details);

  const apply = (next: CreatureDefinition): void => {
    definition = next;
    onChange(definition);
    render();
  };

  const render = (): void => {
    node = Math.min(node, definition.body.length - 1);
    if (pair !== 'all' && pair >= definition.legs.length) pair = 'all';
    const shown = definition.legs[pair === 'all' ? 0 : pair]!;
    const nodeOptions = definition.body.map((_, i) => [String(i), String(i + 1)] as const);
    const pairOptions = [
      ['all', t('panel.allPairs')] as const,
      ...definition.legs.map((leg, i) => [String(i), `${i + 1} (${t('panel.node')} ${leg.bodyNode + 1})`] as const),
    ];

    const body = section(
      'panel.body',
      row('panel.bodyNodes', numberInput(definition.body.length, 1, (v) => apply(edit.setBodyCount(definition, v)))),
      row('panel.bend', numberInput(definition.body[1]?.bend ?? 0, 1, (v) => apply(edit.setBend(definition, v)))),
      row('panel.stanceHeight', numberInput(definition.stanceHeight, 0.02, (v) => apply(edit.setStanceHeight(definition, v)))),
      row('panel.node', selectInput(nodeOptions, String(node), (v) => {
        node = Number(v);
        render();
      })),
      row('panel.pairsOnNode', numberInput(edit.pairsOnNode(definition, node), 1, (v) => apply(edit.setPairsOnNode(definition, node, v)))),
    );

    const table = element(
      'table',
      element('tr', ...['panel.segment', 'panel.axis', ...SEGMENT_KEYS.map((k) => `panel.${k}`)].map((k) => element('th', t(k)))),
      ...shown.segments.map((segment, i) => {
        const change = (next: edit.SegmentChange) => apply(edit.setSegment(definition, pair, i, next));
        const axis = selectInput(
          [['yaw', t('panel.yaw')], ['pitch', t('panel.pitch')]],
          segment.joint.axis,
          (v) => change({ axis: v === 'yaw' ? 'yaw' : 'pitch' }),
        );
        const cells = SEGMENT_KEYS.map((key) => {
          const value = key === 'length' ? segment.length : segment.joint[key];
          return numberInput(value, key === 'length' ? 0.02 : 5, (v) => change({ [key]: v }));
        });
        return element('tr', ...[String(i + 1), axis, ...cells].map((c) => element('td', c)));
      }),
    );

    const legs = section(
      'panel.legs',
      row('panel.pair', selectInput(pairOptions, String(pair), (v) => {
        pair = v === 'all' ? 'all' : Number(v);
        render();
      })),
      row('panel.segments', numberInput(shown.segments.length, 1, (v) => apply(edit.setSegmentCount(definition, pair, v)))),
      row('panel.heading', numberInput(shown.heading, 5, (v) => apply(edit.setLeg(definition, pair, { heading: v })))),
      row('panel.reach', numberInput(shown.reach, 0.05, (v) => apply(edit.setLeg(definition, pair, { reach: v })))),
      table,
    );

    const gait = section(
      'panel.gait',
      ...GAIT_KEYS.map((key) =>
        row(`panel.${key}`, numberInput(definition.gait[key], 0.02, (v) => apply(edit.setGait(definition, key, v)))),
      ),
    );
    const movement = section(
      'panel.movement',
      ...MOVEMENT_KEYS.map((key) =>
        row(`panel.${key}`, numberInput(definition.movement[key], key === 'chargeTime' ? 0.1 : 1, (v) =>
          apply(edit.setMovement(definition, key, v)),
        )),
      ),
    );

    const reset = element('button', t('panel.reset'));
    reset.addEventListener('click', () => apply(preset));
    content.replaceChildren(body, legs, gait, movement, reset);
  };

  return {
    /** writes the texts in the current language, keeping the edits */
    relabel(): void {
      summary.textContent = t('panel.title');
      render();
    },
    /** fills the panel with a preset, dropping earlier edits */
    load(next: CreatureDefinition): void {
      preset = definition = next;
      pair = 'all';
      node = 0;
      render();
    },
  };
}
