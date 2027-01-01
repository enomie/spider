/** Which backpack the demo's humanoid wears. */
import { BACKPACKS, type BackpackName } from '../shared/backpack';
import { loadText, saveText } from './browser-store';
import { t } from './i18n';

const STORAGE_KEY = 'spider.backpack';

export function loadBackpack(): BackpackName {
  const stored = loadText(STORAGE_KEY);
  return stored && stored in BACKPACKS ? (stored as BackpackName) : 'jetpack';
}

export function createBackpackPicker(host: HTMLElement, onChange: (name: BackpackName) => void) {
  const select = document.createElement('select');
  select.addEventListener('change', () => {
    select.blur();
    saveText(STORAGE_KEY, select.value);
    onChange(select.value as BackpackName);
  });
  host.append(select);
  const relabel = (): void => {
    select.title = t('backpack.title');
    select.setAttribute('aria-label', select.title);
    select.replaceChildren(...Object.keys(BACKPACKS).map((name) => new Option(`${select.title}: ${t(`backpack.${name as BackpackName}`)}`, name)));
    select.value = loadBackpack();
  };
  relabel();
  return { relabel };
}
