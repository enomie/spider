import {
  CROWN_SHAPES, LEAF_ARRANGEMENTS, LEAF_SHAPES, PLANT_PRESETS, PRESET_NAMES, SETTING_RANGES,
  type CrownShape, type LeafArrangement, type LeafShape, type NumericSetting, type PlantDefinition, type PresetName,
} from '../core';
import { t } from './i18n';

export interface PanelState {
  definition: PlantDefinition;
  seed: number;
  /** how many plants stand on the field */
  count: number;
}

const PLANT_COUNTS = [1, 10, 50, 200];

/** builds the settings panel and calls `onChange` with every change */
export function createPanel(host: HTMLElement, onChange: (state: PanelState, isReframe: boolean) => void): void {
  const state: PanelState = { definition: structuredClone(PLANT_PRESETS.shrub), seed: 1, count: 1 };
  const refreshers: (() => void)[] = [];

  const addRow = (label: string, control: HTMLElement): void => {
    const row = document.createElement('label');
    row.append(t(label), control);
    host.append(row);
  };
  const addSelect = (label: string, values: readonly string[], onPick: (value: string) => void): HTMLSelectElement => {
    const select = document.createElement('select');
    for (const value of values) select.add(new Option(t(`${label}.${value}`), value));
    select.addEventListener('change', () => onPick(select.value));
    addRow(label, select);
    return select;
  };

  const preset = addSelect('preset', PRESET_NAMES, (name) => {
    state.definition = structuredClone(PLANT_PRESETS[name as PresetName]);
    for (const refresh of refreshers) refresh();
    onChange(state, true);
  });
  preset.value = 'shrub';

  for (const key of Object.keys(SETTING_RANGES) as NumericSetting[]) {
    const input = document.createElement('input');
    input.type = 'range';
    const { min, max, step } = SETTING_RANGES[key];
    Object.assign(input, { min: String(min), max: String(max), step: String(step) });
    input.addEventListener('input', () => {
      state.definition.settings[key] = input.valueAsNumber;
      onChange(state, false);
    });
    refreshers.push(() => (input.value = String(state.definition.settings[key])));
    addRow(key, input);
  }

  const arrangement = addSelect('arrangement', LEAF_ARRANGEMENTS, (value) => {
    state.definition.settings.arrangement = value as LeafArrangement;
    onChange(state, false);
  });
  refreshers.push(() => (arrangement.value = state.definition.settings.arrangement));

  const leafShape = addSelect('leafShape', LEAF_SHAPES, (value) => {
    state.definition.settings.leafShape = value as LeafShape;
    onChange(state, false);
  });
  refreshers.push(() => (leafShape.value = state.definition.settings.leafShape));

  const crownShape = addSelect('crownShape', CROWN_SHAPES, (value) => {
    state.definition.settings.crownShape = value as CrownShape;
    onChange(state, false);
  });
  refreshers.push(() => (crownShape.value = state.definition.settings.crownShape));

  const count = document.createElement('select');
  for (const value of PLANT_COUNTS) count.add(new Option(String(value)));
  count.addEventListener('change', () => {
    state.count = Number(count.value);
    onChange(state, true);
  });
  addRow('plantCount', count);

  const button = document.createElement('button');
  button.textContent = t('newPlant');
  button.addEventListener('click', () => {
    state.seed += 1;
    onChange(state, false);
  });
  host.append(button);

  for (const refresh of refreshers) refresh();
  onChange(state, true);
}
