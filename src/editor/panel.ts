/** The bar of the body editor: what is edited and shown, tools and colors, saving and loading. */
import { t } from '../app/i18n';
import { HUMANOID_PARTS, type HumanoidPart } from '../app/part-variants';
import type { MeshEditTool } from '../mesh-edit/mesh-edit-session';
import { BODY_COLORS, FIGURE_COLOR_NAMES, FIGURE_SHADES, hexOf, isFigureColor, STATUS_STATES, type BodyColor, type FigureColor, type FigureColors, type StatusState } from '../shared/skeleton/body-palette';
import { brushFor } from './paint';
import { MOVEMENTS, type Movement } from './preview';
import { FIGURES, type Figure } from './subjects';

export interface PanelSession {
  state(): {
    tool: MeshEditTool;
    refused: boolean;
    hasSelection: boolean;
    selectedTriangles: number;
    canUndo: boolean;
    canRedo: boolean;
  };
  setTool(tool: MeshEditTool): void;
  setSoftRadius(radius: number): void;
  deletePoint(): void;
  flipEdge(): void;
  clearSelection(): void;
  undo(): void;
  redo(): void;
  focusSelection(): void;
  setBrush(color: BodyColor): void;
}

/** what of the humanoid is on the stage: one part to edit, or all of them to look at */
export type ShownPart = HumanoidPart | 'whole';

export interface PanelActions {
  choose(figure: Figure, part: ShownPart): void;
  /** puts a variant of a part on, without changing which part is edited */
  wear(part: HumanoidPart, variant: string): void;
  variants(part: HumanoidPart): string[];
  variantOf(part: HumanoidPart): string;
  figureColors(): FigureColors;
  setStatus(state: StatusState): void;
  setFigureColor(name: FigureColor, shade: number): void;
  /** none shows the shape to edit */
  show(movement: Movement | undefined): void;
  pause(isPaused: boolean): void;
  save(): void;
  load(file: File): void;
}

const TOOLS = ['none', 'move', 'add', 'paint', 'select'] as const;

export function createPanel(host: HTMLElement, session: () => PanelSession, actions: PanelActions) {
  const bar = document.createElement('div');
  bar.className = 'bar';

  const tool = document.createElement('select');
  tool.setAttribute('aria-label', t('editor.tool'));
  for (const id of TOOLS) tool.add(new Option(t(`editor.tool.${id}`), id));
  tool.addEventListener('change', () => session().setTool(tool.value as MeshEditTool));

  const soft = document.createElement('label');
  const radius = document.createElement('input');
  radius.type = 'range';
  radius.min = '0';
  radius.max = '40';
  radius.value = '0';
  const centimetres = document.createElement('output');
  soft.append(t('editor.soft'), radius, centimetres);
  radius.addEventListener('input', () => {
    session().setSoftRadius(Number(radius.value) / 100);
    sync();
  });

  const button = (key: string, onClick: () => void): HTMLButtonElement => {
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = t(key);
    node.addEventListener('click', onClick);
    return node;
  };
  const deletePoint = button('editor.delete', () => session().deletePoint());
  const flipEdge = button('editor.flip', () => session().flipEdge());
  const clearSelection = button('editor.clear', () => session().clearSelection());
  const undo = button('editor.undo', () => session().undo());
  const redo = button('editor.redo', () => session().redo());
  const focus = button('editor.focus', () => session().focusSelection());
  const note = document.createElement('p');

  const colors = document.createElement('span');
  colors.setAttribute('role', 'group');
  colors.setAttribute('aria-label', t('editor.colors'));
  let brush: BodyColor = 'black';
  const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
  const createSwatch = (host: HTMLElement, name: string, onClick: () => void): HTMLButtonElement => {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'swatch';
    swatch.title = name;
    swatch.setAttribute('aria-label', name);
    swatch.addEventListener('click', () => {
      onClick();
      sync();
    });
    host.append(swatch);
    return swatch;
  };
  const swatches = BODY_COLORS.map((color) => {
    const swatch = createSwatch(colors, t(`editor.color.${color}`), () => {
      brush = color;
      session().setBrush(color);
    });
    return [color, swatch] as const;
  });

  // the humanoid's own colors, each from its shades
  const own = document.createElement('div');
  own.className = 'bar own';
  const shades = FIGURE_COLOR_NAMES.flatMap((name) => {
    const group = document.createElement('span');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t(`editor.color.${name}`));
    group.append(t(`editor.color.${name}`));
    own.append(group);
    return FIGURE_SHADES[name].map((shade, i) => {
      const swatch = createSwatch(group, `${t(`editor.color.${name}`)} ${i + 1}`, () => actions.setFigureColor(name, shade));
      swatch.style.background = css(shade);
      return [name, shade, swatch] as const;
    });
  });

  const select = (key: string, ids: readonly string[]): HTMLSelectElement => {
    const node = document.createElement('select');
    node.setAttribute('aria-label', t(key));
    for (const id of ids) node.add(new Option(t(`${key}.${id}`), id));
    return node;
  };
  const figure = select('editor.figure', FIGURES);
  const part = select('editor.part', [...HUMANOID_PARTS, 'whole']);
  for (const node of [figure, part]) {
    node.addEventListener('change', () => {
      node.blur();
      actions.choose(figure.value as Figure, part.value as ShownPart);
      sync();
    });
  }

  // one variant choice per part, so they can be combined freely
  const variants = HUMANOID_PARTS.map((of) => {
    const node = document.createElement('select');
    node.setAttribute('aria-label', t(`editor.part.${of}`));
    node.addEventListener('change', () => {
      node.blur();
      actions.wear(of, node.value);
      sync();
    });
    return [of, node] as const;
  });

  // what the status light of a uniform shows, to try it out
  const status = select('editor.status', STATUS_STATES);
  status.setAttribute('aria-label', t('editor.status'));
  status.addEventListener('change', () => {
    status.blur();
    actions.setStatus(status.value as StatusState);
  });

  const view = document.createElement('select');
  view.setAttribute('aria-label', t('editor.view'));
  view.add(new Option(t('editor.view.shape'), ''));
  let listed: Figure | undefined;
  /** each figure has its own movements */
  const listMovements = (of: Figure): void => {
    if (of === listed) return;
    listed = of;
    view.replaceChildren(new Option(t('editor.view.shape'), ''), ...MOVEMENTS[of].map((id) => new Option(t(`editor.view.${id}`), id)));
  };
  let isPaused = false;
  const pause = button('editor.pause', () => {
    isPaused = !isPaused;
    actions.pause(isPaused);
    sync();
  });
  view.addEventListener('change', () => {
    view.blur();
    isPaused = false;
    actions.pause(false);
    actions.show((view.value || undefined) as Movement | undefined);
    sync();
  });

  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    // the same file can be chosen again
    file.value = '';
    if (chosen) actions.load(chosen);
  });
  const save = button('editor.save', () => actions.save());
  const load = button('editor.load', () => file.click());

  const tools = [tool, soft, colors, deletePoint, flipEdge, clearSelection, undo, redo, focus, save, load];
  bar.append(figure, part, ...variants.map(([, node]) => node), view, status, pause, ...tools, file);
  host.append(bar, own, note);

  function sync(): void {
    const state = session().state();
    // adding a point switches back to moving by itself
    tool.value = state.tool;
    listMovements(figure.value as Figure);
    const isShaping = view.value === '';
    const isWhole = figure.value === 'humanoid' && part.value === 'whole';
    for (const element of tools) element.hidden = !isShaping || isWhole;
    pause.hidden = isShaping;
    part.hidden = figure.value !== 'humanoid' || !isShaping;
    for (const [of, node] of variants) {
      node.hidden = part.hidden;
      node.replaceChildren(...actions.variants(of).map((name) => new Option(`${t(`editor.part.${of}`)}: ${name || t('editor.variant.base')}`, name)));
      node.value = actions.variantOf(of);
    }
    figure.hidden = !isShaping;
    status.hidden = figure.value !== 'humanoid';
    pause.textContent = t(isPaused ? 'editor.resume' : 'editor.pause');
    const isHumanoid = figure.value === 'humanoid';
    const chosen = actions.figureColors();
    const usable = brushFor(brush, isHumanoid);
    if (usable !== brush) {
      brush = usable;
      session().setBrush(usable);
    }
    for (const [color, swatch] of swatches) {
      swatch.hidden = isFigureColor(color) && !isHumanoid;
      swatch.style.background = css(hexOf(color, chosen));
      swatch.setAttribute('aria-pressed', String(color === brush));
    }
    own.hidden = !isHumanoid || !isShaping;
    for (const [name, shade, swatch] of shades) swatch.setAttribute('aria-pressed', String(chosen[name] === shade));
    if (!isShaping) {
      note.textContent = t('editor.note.preview');
      return;
    }
    if (isWhole) {
      note.textContent = t('editor.note.whole');
      return;
    }
    const isMoving = state.tool === 'move';
    const isSelecting = state.tool === 'select';
    soft.hidden = deletePoint.hidden = focus.hidden = !isMoving;
    flipEdge.hidden = clearSelection.hidden = !isSelecting;
    colors.hidden = !isSelecting && state.tool !== 'paint';
    deletePoint.disabled = focus.disabled = !state.hasSelection;
    flipEdge.disabled = state.selectedTriangles !== 2;
    clearSelection.disabled = state.selectedTriangles === 0;
    undo.disabled = !state.canUndo;
    redo.disabled = !state.canRedo;
    centimetres.textContent = `${radius.value} cm`;
    note.textContent = t(state.refused ? 'editor.refused' : `editor.note.${state.tool}`);
  }

  /** what an address asked for */
  const show = (of: Figure, shown: HumanoidPart): void => {
    figure.value = of;
    part.value = shown;
    sync();
  };

  return { sync, choose: show };
}
