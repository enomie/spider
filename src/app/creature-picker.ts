import { PRESETS } from '../core';
import { ANIMAL_NAMES } from './animals';
import { t } from './i18n';

// the human on all fours is how the human goes with upright switched off, not a creature of its own to pick
/** the groups of the dropdown: who is in them, and the key of each one's name */
export const PICKER_GROUPS = [
  { key: 'group.arthropods', entries: PRESETS.map(({ id }) => ({ id, key: `preset.${id}` })) },
  { key: 'group.vertebrates', entries: ANIMAL_NAMES.filter((id) => id !== 'humanoidAllFours').map((id) => ({ id: id as string, key: `animals.${id}` })) },
] as const;

export function createCreaturePicker(host: HTMLElement, onPick: (id: string) => void) {
  const label = document.createElement('label');
  const select = document.createElement('select');
  const groups = PICKER_GROUPS.map(({ key, entries }) => {
    const group = document.createElement('optgroup');
    const options = entries.map((entry) => {
      const option = new Option('', entry.id);
      group.append(option);
      return { option, key: entry.key };
    });
    select.append(group);
    return { group, key, options };
  });
  select.addEventListener('change', () => {
    onPick(select.value);
    select.blur(); // the keys go back to the creature
  });
  label.append(select);
  host.append(label);

  /** writes the texts in the current language */
  const relabel = (): void => {
    select.title = t('creature.label');
    select.setAttribute('aria-label', select.title);
    for (const { group, key, options } of groups) {
      group.label = t(key);
      for (const entry of options) entry.option.text = t(entry.key);
    }
  };
  relabel();
  return {
    relabel,
    /** shows who is picked, without picking */
    select: (id: string): void => void (select.value = id),
  };
}
