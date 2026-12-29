/** The panel at the left, the same for every creature and animal: folding groups of sliders, a debug view, a reset. */
import { t } from './i18n';

export interface SliderOptions {
  label: string;
  range: readonly [min: number, max: number];
  value: number;
  step?: number;
  /** reports every move of the slider; without it only the value it is left at */
  isLive?: boolean;
  onChange: (value: number) => void;
}

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (Node | string)[]) => {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
};

const row = (label: string, ...controls: HTMLElement[]) => element('label', element('span', label), ...controls);

/** a slider with its number beside it; a typed number may lie outside what the slider reaches */
export function createSlider({ label, range: [min, max], value, step, isLive = false, onChange }: SliderOptions): HTMLElement {
  const slider = element('input');
  Object.assign(slider, { type: 'range', min: String(min), max: String(max), step: step === undefined ? 'any' : String(step) });
  slider.value = String(value);
  slider.setAttribute('aria-label', label);
  const number = element('input');
  Object.assign(number, { type: 'number', step: String(step ?? 0.01) });
  const show = (next: number) => (number.value = String(Math.round(next * 1000) / 1000));
  show(value);
  slider.addEventListener('input', () => {
    show(slider.valueAsNumber);
    if (isLive) onChange(slider.valueAsNumber);
  });
  if (!isLive) slider.addEventListener('change', () => onChange(slider.valueAsNumber));
  number.addEventListener('change', () => {
    const next = number.valueAsNumber;
    if (!Number.isFinite(next)) return;
    slider.value = String(next);
    onChange(next);
  });
  return row(label, slider, number);
}

export function createSelect(
  label: string,
  options: readonly (readonly [value: string, label: string])[],
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  const select = element('select');
  for (const [option, text] of options) select.add(new Option(text, option));
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  return row(label, select);
}

export interface PanelContent {
  /** each a key that stays the same across languages, the title shown and what is in it */
  groups: readonly { key: string; title: string; rows: readonly Node[] }[];
  onReset: () => void;
  /** none: nothing to show for this one */
  onDebug?: () => void;
  /** none: it has no fur to take off */
  onFur?: () => void;
}

export function createSidePanel(host: HTMLElement) {
  const summary = element('summary');
  const content = element('div');
  const root = element('details', summary, content);
  root.className = 'side-panel';
  host.append(root);
  const open = new Set<string>();
  // a control that kept the focus would swallow the arrow keys
  root.addEventListener('change', (event) => (event.target as HTMLElement).blur());

  const button = (text: string, onClick: () => void) => {
    const node = element('button', text);
    node.type = 'button';
    node.addEventListener('click', () => {
      node.blur();
      onClick();
    });
    return node;
  };

  return {
    render({ groups, onReset, onDebug, onFur }: PanelContent): void {
      summary.textContent = t('panel.title');
      content.replaceChildren(
        ...(onDebug ? [button(t('panel.debugView'), onDebug)] : []),
        ...(onFur ? [button(t('panel.fur'), onFur)] : []),
        ...groups.map(({ key, title, rows }) => {
          const group = element('details', element('summary', title), ...rows);
          group.open = open.has(key);
          group.addEventListener('toggle', () => (group.open ? open.add(key) : open.delete(key)));
          return group;
        }),
        button(t('panel.reset'), onReset),
      );
    },
  };
}
