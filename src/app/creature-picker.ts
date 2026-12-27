import { PRESETS, type CreatureDefinition } from '../core';
import { t } from './i18n';

export function createCreaturePicker(host: HTMLElement, onPick: (definition: CreatureDefinition) => void) {
  const label = document.createElement('label');
  const select = document.createElement('select');
  for (const { id } of PRESETS) select.add(new Option('', id));
  select.addEventListener('change', () => {
    onPick(PRESETS.find((p) => p.id === select.value)!);
    select.blur(); // the keys go back to the creature
  });
  label.append(select);
  host.append(label);

  /** writes the texts in the current language */
  const relabel = (): void => {
    select.title = t('creature.label');
    select.setAttribute('aria-label', select.title);
    PRESETS.forEach(({ id }, i) => (select.options[i]!.text = t(`preset.${id}`)));
  };
  relabel();
  return { relabel };
}
