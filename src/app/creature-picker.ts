import { PRESETS, type CreatureDefinition } from '../core';
import { t } from './i18n';

export function createCreaturePicker(host: HTMLElement, onPick: (definition: CreatureDefinition) => void): void {
  const label = document.createElement('label');
  const select = document.createElement('select');
  for (const { id } of PRESETS) select.add(new Option(t(`preset.${id}`), id));
  select.addEventListener('change', () => onPick(PRESETS.find((p) => p.id === select.value)!));
  label.append(`${t('creature.label')} `, select);
  host.append(label);
}
