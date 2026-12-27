import { t } from './i18n';

/** Overlay shown while the game is paused: the controls, `content` and a button to resume. Escape toggles it. */
export function createPauseMenu(host: HTMLElement, content: HTMLElement, onToggle: (isOpen: boolean) => void) {
  const title = document.createElement('h1');
  const controls = document.createElement('ul');
  const resume = document.createElement('button');
  resume.type = 'button';
  resume.className = 'primary';

  const dialog = document.createElement('div');
  dialog.className = 'menu';
  dialog.setAttribute('role', 'dialog');
  dialog.append(title, controls, content, resume);
  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';
  backdrop.hidden = true;
  backdrop.append(dialog);
  host.append(backdrop);

  let isShown = false;
  const set = (isOpen: boolean): void => {
    if (isShown === isOpen) return;
    isShown = isOpen;
    backdrop.hidden = !isOpen;
    if (!isOpen) (document.activeElement as HTMLElement | null)?.blur();
    onToggle(isOpen);
  };
  resume.addEventListener('click', () => set(false));
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) set(false);
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && !event.repeat) set(!isShown);
  });

  /** writes the texts in the current language */
  const relabel = (): void => {
    title.textContent = t('menu.title');
    dialog.setAttribute('aria-label', t('menu.title'));
    resume.textContent = t('menu.resume');
    controls.replaceChildren(
      ...t('controls.hint')
        .split(' · ')
        .map((text) => Object.assign(document.createElement('li'), { textContent: text })),
    );
  };
  relabel();

  return {
    relabel,
    toggle: (): void => set(!isShown),
    isOpen: (): boolean => isShown,
  };
}
