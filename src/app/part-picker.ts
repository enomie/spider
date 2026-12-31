/** One choice per part of the humanoid, shown while it is on the stage. */
import { listVariants } from './body-library';
import { t } from './i18n';
import { HUMANOID_PARTS, loadPartChoice, savePartChoice } from './part-variants';

export function createPartPicker(host: HTMLElement, onChange: () => void) {
  const bar = document.createElement('div');
  bar.className = 'part-picker';
  bar.hidden = true;
  host.append(bar);

  const selects = HUMANOID_PARTS.map((part) => {
    const select = document.createElement('select');
    select.addEventListener('change', () => {
      select.blur();
      savePartChoice({ ...loadPartChoice(), [part]: select.value });
      onChange();
    });
    bar.append(select);
    return [part, select] as const;
  });

  const relabel = (): void => {
    const choice = loadPartChoice();
    for (const [part, select] of selects) {
      select.title = t(`editor.part.${part}`);
      select.setAttribute('aria-label', select.title);
      select.replaceChildren(...listVariants(part).map((variant) => new Option(`${select.title}: ${variant || t('editor.variant.base')}`, variant)));
      select.value = choice[part];
      // the chosen file is gone
      if (select.selectedIndex < 0) select.value = '';
    }
  };
  relabel();

  return {
    /** the row of choices, for others of the humanoid to join */
    bar,
    relabel,
    show(isShown: boolean): void {
      bar.hidden = !isShown;
    },
  };
}
