import { LOCALES, language, setLanguage, t, type Language } from './i18n';

/** icons from Tabler Icons (MIT, see tabler-license.txt), as used in ragdoll-fun */
const FULLSCREEN_ON =
  '<path d="M4 8v-2a2 2 0 0 1 2 -2h2"/><path d="M4 16v2a2 2 0 0 0 2 2h2"/><path d="M16 4h2a2 2 0 0 1 2 2v2"/><path d="M16 20h2a2 2 0 0 0 2 -2v-2"/>';
const FULLSCREEN_OFF =
  '<path d="M15 19v-2a2 2 0 0 1 2 -2h2"/><path d="M15 5v2a2 2 0 0 0 2 2h2"/><path d="M5 15h2a2 2 0 0 1 2 2v2"/><path d="M5 9h2a2 2 0 0 0 2 -2v-2"/>';
const MENU = '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>';

const icon = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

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

function name(node: HTMLElement, key: string): void {
  node.title = t(key);
  node.setAttribute('aria-label', node.title);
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

  const menu = button(onMenu);
  menu.className = 'tile';
  menu.innerHTML = icon(MENU);

  const relabel = (): void => {
    const isFull = document.fullscreenElement !== null;
    name(languages, 'toolbar.language');
    for (const [id, choice] of choices) choice.setAttribute('aria-pressed', String(id === language));
    fullscreen.innerHTML = icon(isFull ? FULLSCREEN_OFF : FULLSCREEN_ON);
    name(fullscreen, isFull ? 'toolbar.fullscreenOff' : 'toolbar.fullscreenOn');
    name(menu, 'toolbar.menu');
  };
  relabel();
  host.append(languages, fullscreen, menu);
}
