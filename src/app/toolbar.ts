// icons from Tabler Icons (MIT, see ../icons/tabler-license.txt)
import fullscreenEnterIcon from '../icons/fullscreen-enter.svg?raw';
import fullscreenExitIcon from '../icons/fullscreen-exit.svg?raw';
import menuIcon from '../icons/menu.svg?raw';
import { LOCALES, language, setLanguage, t, type Language } from './i18n';

/** a button that gives the keys back to the creature after a click */
function button(onClick: () => void): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  node.addEventListener('click', () => {
    node.blur();
    onClick();
  });
  return node;
}

/** puts an icon file into the button, hidden from screen readers: the button carries the name */
function showIcon(node: HTMLElement, svg: string): void {
  node.innerHTML = svg;
  node.firstElementChild?.setAttribute('aria-hidden', 'true');
}

function name(node: HTMLElement, key: string): void {
  node.title = t(key);
  node.setAttribute('aria-label', node.title);
}

/** the button with the menu icon; `nameKey` is what it is called */
export function createMenuButton(onMenu: () => void, nameKey: string): HTMLButtonElement {
  const menu = button(onMenu);
  menu.className = 'tile';
  showIcon(menu, menuIcon);
  name(menu, nameKey);
  return menu;
}

/** Language switch, fullscreen toggle and menu button, appended to `host`. */
export function createToolbar(host: HTMLElement, onLanguage: () => void, onMenu: () => void): void {
  const languages = document.createElement('div');
  languages.className = 'segmented';
  languages.setAttribute('role', 'group');
  const choices = (['de', 'en'] as const satisfies readonly (keyof typeof LOCALES)[]).map((id: Language) => {
    const choice = button(() => {
      setLanguage(id);
      relabel();
      onLanguage();
    });
    choice.textContent = id.toUpperCase();
    choice.lang = id;
    languages.append(choice);
    return [id, choice] as const;
  });

  const fullscreen = button(() => {
    // refused by the browser: the button simply stays as it is
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    void change.catch(() => undefined);
  });
  fullscreen.className = 'tile';
  fullscreen.hidden = !document.fullscreenEnabled;
  document.addEventListener('fullscreenchange', () => relabel());

  const menu = createMenuButton(onMenu, 'toolbar.menu');

  const relabel = (): void => {
    const isFull = document.fullscreenElement !== null;
    name(languages, 'toolbar.language');
    for (const [id, choice] of choices) choice.setAttribute('aria-pressed', String(id === language));
    showIcon(fullscreen, isFull ? fullscreenExitIcon : fullscreenEnterIcon);
    name(fullscreen, isFull ? 'toolbar.fullscreenOff' : 'toolbar.fullscreenOn');
    name(menu, 'toolbar.menu');
  };
  relabel();
  host.append(languages, fullscreen, menu);
}
