/** The bar of the body editor: what is edited and shown, tools and colors, saving and loading. */
import { HUMANOID_PARTS, type HumanoidPart } from '../app/body-library';
import { t } from '../app/i18n';
import type { MeshEditTool } from '../mesh-edit/mesh-edit-session';
import { BODY_COLORS, BODY_PALETTE, type BodyColor } from '../shared/skeleton/body-palette';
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

export interface PanelActions {
  choose(figure: Figure, part: HumanoidPart): void;
  /** none shows the shape to edit */
  show(movement: Movement | undefined): void;
  pause(isPaused: boolean): void;
  save(): void;
  load(file: File): void;
}

const TOOLS = ['move', 'add', 'paint', 'select'] as const;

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
  const swatches = BODY_COLORS.map((color) => {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'swatch';
    swatch.style.background = `#${BODY_PALETTE[color].toString(16).padStart(6, '0')}`;
    swatch.title = t(`editor.color.${color}`);
    swatch.setAttribute('aria-label', swatch.title);
    swatch.addEventListener('click', () => {
      brush = color;
      session().setBrush(color);
      sync();
    });
    colors.append(swatch);
    return [color, swatch] as const;
  });

  const select = (key: string, ids: readonly string[]): HTMLSelectElement => {
    const node = document.createElement('select');
    node.setAttribute('aria-label', t(key));
    for (const id of ids) node.add(new Option(t(`${key}.${id}`), id));
    return node;
  };
  const figure = select('editor.figure', FIGURES);
  const part = select('editor.part', HUMANOID_PARTS);
  for (const node of [figure, part]) {
    node.addEventListener('change', () => {
      node.blur();
      actions.choose(figure.value as Figure, part.value as HumanoidPart);
      sync();
    });
  }

  const view = document.createElement('select');
  view.setAttribute('aria-label', t('editor.view'));
  view.add(new Option(t('editor.view.shape'), ''));
  for (const id of MOVEMENTS) view.add(new Option(t(`editor.view.${id}`), id));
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
  bar.append(figure, part, view, pause, ...tools, file);
  host.append(bar, note);

  function sync(): void {
    const state = session().state();
    // adding a point switches back to moving by itself
    tool.value = state.tool;
    const isShaping = view.value === '';
    for (const element of tools) element.hidden = !isShaping;
    pause.hidden = isShaping;
    part.hidden = figure.value !== 'humanoid' || !isShaping;
    // the movements are those of the tiger so far
    view.hidden = figure.value !== 'tiger';
    figure.hidden = !isShaping;
    pause.textContent = t(isPaused ? 'editor.resume' : 'editor.pause');
    for (const [color, swatch] of swatches) swatch.setAttribute('aria-pressed', String(color === brush));
    if (!isShaping) {
      note.textContent = t('editor.note.preview');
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

  return { sync };
}
