import { t } from './i18n';
import './menu.css';
import { createPageNavigation, type PageId } from './page-navigation';

/**
 * Overlay with a button to close it and the links to all pages. Escape toggles it.
 * In the game it pauses and also lists the controls.
 */
export function createPauseMenu(host: HTMLElement, page: PageId, onToggle: (isOpen: boolean) => void) {
  const isGame = page === 'game';
  const navigation = createPageNavigation(page);
  const title = document.createElement('h1');
  const controls = document.createElement('ul');
  const resume = document.createElement('button');
  resume.type = 'button';
  resume.className = 'primary';

  const dialog = document.createElement('div');
  dialog.className = 'menu';
  dialog.setAttribute('role', 'dialog');
  dialog.append(title, ...(isGame ? [controls] : []), resume, navigation.root);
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
    title.textContent = t(isGame ? 'menu.title' : 'navigation.title');
    dialog.setAttribute('aria-label', title.textContent);
    resume.textContent = t(isGame ? 'menu.resume' : 'menu.close');
    navigation.relabel();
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
