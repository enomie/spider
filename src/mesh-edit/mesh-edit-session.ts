// src/mesh-edit/mesh-edit-session.ts
// Editing a triangle net with the mouse: move, add and delete points (markers and gizmo), paint triangles, or select
// triangles to color them together or flip their edge; wireframe, undo and redo.
import * as THREE from 'three/webgpu';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { MeshNet, MeshNetRules, MeshTriangle } from './mesh-net.ts';
import { createMeshPointHandles, type MeshPointHandle } from './mesh-point-handles.ts';
import { createMeshFaceHighlight } from './mesh-face-highlight.ts';
import { addMeshPoint, deleteMeshPoint, flipMeshEdge } from './mesh-net-topology.ts';
import { moveMeshPoint } from './mesh-net-move.ts';

/** A click that moved further than this was a camera drag. */
const CLICK_SLOP_PX = 4;
/** Distance between the samples along a mouse stroke. */
const STROKE_STEP_PX = 3;
/** `none` edits nothing: clicks and drags only turn the camera. */
export type MeshEditTool = 'none' | 'move' | 'add' | 'paint' | 'select';

export function createMeshEditSession<P, T extends MeshTriangle, N extends MeshNet<P, T>, C = never>(params: {
  rules: MeshNetRules<P>;
  /** The net being edited; `null` while nothing is edited. */
  read: () => N | null;
  write: (net: N) => void;
  /** The non-indexed geometry the net is drawn with, faces in triangle order (a mirrored net: two per triangle). */
  geometry: () => THREE.BufferGeometry | null;
  /** Net coordinates are the coordinates under this node. In the scene they must equal world coordinates. */
  anchor: THREE.Object3D;
  /** Coloring of triangles; without it the paint tool does nothing. */
  paint?: {
    initialBrush: C;
    canPaint: (net: N, triangle: number) => boolean;
    /** The same object if nothing changes. */
    paint: (net: N, triangles: ReadonlySet<number>, brush: C) => N;
  };
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  /** Moved to the selected point by `focusSelection`. */
  orbitPivot: THREE.Vector3;
  setOrbitEnabled: (enabled: boolean) => void;
  onChange: () => void;
}) {
  const { rules, read, write, geometry, anchor, scene, camera, canvas, orbitPivot, setOrbitEnabled, onChange } = params;
  const facesPerTriangle = rules.mirrored ? 2 : 1;
  const handles = createMeshPointHandles(anchor, { mirrored: rules.mirrored });
  const highlight = createMeshFaceHighlight(anchor, facesPerTriangle);
  const wireMaterial = new THREE.MeshBasicMaterial({
    color: '#000000',
    wireframe: true,
    transparent: true,
    opacity: 0.25
  });
  let wire: THREE.Mesh | null = null;
  type HistoryEntry = { before: N; after: N };

  const dummy = new THREE.Object3D();
  const gizmo = new TransformControls(camera, canvas);
  gizmo.setSize(0.6);
  const gizmoHelper = gizmo.getHelper();
  scene.add(dummy, gizmoHelper);

  let selected: MeshPointHandle | null = null;
  let softRadiusM = 0;
  let tool: MeshEditTool = 'move';
  let brush = params.paint?.initialBrush;
  const selectedTriangles = new Set<number>();
  /** Set when the last change of the net was refused. */
  let refused = false;
  /** Whether the running selection stroke adds triangles or removes them. */
  let strokeSelects = true;
  /** Shape at the start of the running gizmo drag or paint stroke. */
  let dragStart: N | null = null;
  const undoStack: HistoryEntry[] = [];
  const redoStack: HistoryEntry[] = [];

  /** Markers, gizmo and highlight after a change of selection or shape. */
  const refresh = (): void => {
    const net = read();
    // a changed number of triangles brings a new geometry
    const drawn = geometry();
    if (wire !== null && drawn !== null) {
      wire.geometry = drawn;
    }
    const markers = (tool === 'move' || tool === 'add') && net !== null ? net.points : null;
    handles.show(
      markers?.map((point) => ({ p: rules.positionOf(point), locked: rules.isLocked(point) })) ?? null,
      selected
    );
    highlight.show(wire?.geometry ?? null, selectedTriangles);
    // stale after any change; the next mouse move shows it again
    hidePreview();
    if (net === null || selected === null) {
      gizmo.detach();
    } else {
      const [x, y, z] = rules.positionOf(net.points[selected.index]);
      dummy.position.set(x * selected.side, y, z);
      gizmo.attach(dummy);
    }
    onChange();
  };

  const record = (before: N, after: N): void => {
    if (after !== before) {
      refused = false;
      undoStack.push({ before, after });
      redoStack.length = 0;
    }
  };

  gizmo.addEventListener('dragging-changed', (event) => {
    const dragging = event.value === true;
    setOrbitEnabled(!dragging);
    const net = read();
    if (net === null) {
      return;
    }
    if (dragging) {
      dragStart = net;
      return;
    }
    if (dragStart !== null) {
      record(dragStart, net);
    }
    dragStart = null;
    refresh();
  });
  gizmo.addEventListener('objectChange', () => {
    if (dragStart === null || selected === null) {
      return;
    }
    const { x, y, z } = dummy.position;
    // always from the shape at the start of the drag, so the soft shares do not add up
    const points = moveMeshPoint(dragStart, rules, selected.index, [x * selected.side, y, z], softRadiusM);
    write({ ...dragStart, points });
    refresh();
  });

  const raycaster = new THREE.Raycaster();
  /** Where the mouse meets the edited net. */
  const surfaceAt = (x: number, y: number): { triangle: number; point: THREE.Vector3 } | null => {
    if (read() === null || wire === null) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    raycaster.setFromCamera(
      new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2),
      camera
    );
    const hit = raycaster.intersectObject(wire, false).at(0);
    if (hit?.faceIndex === undefined || hit.faceIndex === null) {
      return null;
    }
    return {
      triangle: Math.floor(hit.faceIndex / facesPerTriangle),
      point: anchor.worldToLocal(hit.point.clone())
    };
  };
  const paintableTriangleAt = (x: number, y: number): number | null => {
    const hit = surfaceAt(x, y);
    const net = read();
    if (hit === null || net === null) {
      return null;
    }
    // selecting works without painting
    return params.paint?.canPaint(net, hit.triangle) ?? true ? hit.triangle : null;
  };
  /** The net with a new point under the mouse; `null` off the part or where none can be added. */
  const addedAt = (x: number, y: number) => {
    const hit = surfaceAt(x, y);
    const before = read();
    if (hit === null || before === null) {
      return null;
    }
    const added = addMeshPoint<P, T, N>(before, rules, hit.triangle, hit.point);
    const side: 1 | -1 = rules.mirrored && hit.point.x < 0 ? -1 : 1;
    return added === null ? null : { ...added, before, side };
  };
  const previewAt = (x: number, y: number): void => {
    const added = addedAt(x, y);
    handles.preview(
      added === null
        ? null
        : { p: rules.positionOf(added.net.points[added.index]), side: added.side, onEdge: added.onEdge }
    );
  };
  const hidePreview = (): void => {
    handles.preview(null);
  };
  /** Adds the previewed point and goes on with moving it. */
  const addPointAt = (x: number, y: number): void => {
    const added = addedAt(x, y);
    if (added === null) {
      return;
    }
    write(added.net);
    record(added.before, added.net);
    tool = 'move';
    selected = { index: added.index, side: added.side };
    refresh();
  };
  const paint = (triangles: ReadonlySet<number>): void => {
    const net = read();
    if (net === null || params.paint === undefined) {
      return;
    }
    const painted = params.paint.paint(net, triangles, brush as C);
    if (painted !== net) {
      write(painted);
    }
  };
  /** One sample of a paint or selection stroke. */
  const strokeOver = (triangle: number): void => {
    if (tool === 'paint') {
      paint(new Set([triangle]));
    } else if (selectedTriangles.has(triangle) !== strokeSelects) {
      if (strokeSelects) {
        selectedTriangles.add(triangle);
      } else {
        selectedTriangles.delete(triangle);
      }
      highlight.show(wire?.geometry ?? null, selectedTriangles);
      onChange();
    }
  };

  let pressedAt: { x: number; y: number } | null = null;
  /** Last mouse position of the running paint or selection stroke. */
  let strokeAt: { x: number; y: number } | null = null;
  const onPointerDown = (event: PointerEvent): void => {
    // `axis` is set while the mouse is over the gizmo
    pressedAt = event.button === 0 && gizmo.axis === null ? { x: event.clientX, y: event.clientY } : null;
    if ((tool !== 'paint' && tool !== 'select') || pressedAt === null) {
      return;
    }
    // a stroke starting on the part paints or selects, one starting beside it turns the camera
    const triangle = paintableTriangleAt(pressedAt.x, pressedAt.y);
    if (triangle !== null) {
      dragStart = tool === 'paint' ? read() : null;
      strokeSelects = !selectedTriangles.has(triangle);
      strokeAt = pressedAt;
      setOrbitEnabled(false);
      strokeOver(triangle);
    }
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (tool === 'add') {
      // no preview while the camera is dragged
      if (event.buttons === 0) {
        previewAt(event.clientX, event.clientY);
      } else {
        hidePreview();
      }
      return;
    }
    if (strokeAt === null) {
      return;
    }
    const dx = event.clientX - strokeAt.x;
    const dy = event.clientY - strokeAt.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STROKE_STEP_PX));
    for (let i = 1; i <= steps; i += 1) {
      const triangle = paintableTriangleAt(strokeAt.x + (dx * i) / steps, strokeAt.y + (dy * i) / steps);
      if (triangle !== null) {
        strokeOver(triangle);
      }
    }
    strokeAt = { x: event.clientX, y: event.clientY };
  };
  const endStroke = (): void => {
    const net = read();
    if (strokeAt === null || net === null) {
      return;
    }
    strokeAt = null;
    if (dragStart !== null) {
      record(dragStart, net);
    }
    dragStart = null;
    setOrbitEnabled(true);
    onChange();
  };
  const onPointerUp = (event: PointerEvent): void => {
    const start = pressedAt;
    pressedAt = null;
    if (strokeAt !== null) {
      endStroke();
      return;
    }
    if (start === null || wire === null || Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX) {
      return;
    }
    if (tool === 'add') {
      addPointAt(event.clientX, event.clientY);
      return;
    }
    if (tool !== 'move') {
      return;
    }
    selected = handles.pick({ x: event.clientX, y: event.clientY }, canvas, camera, wire);
    refresh();
  };

  /** Applies a change of the net and records it; `null` is a refused change. */
  const change = (before: N, after: N | null): void => {
    if (after === null) {
      refused = true;
    } else {
      write(after);
      record(before, after);
    }
    refresh();
  };

  const step = (from: HistoryEntry[], to: HistoryEntry[], side: keyof HistoryEntry): void => {
    const entry = dragStart === null ? from.pop() : undefined;
    if (entry === undefined) {
      return;
    }
    to.push(entry);
    write(entry[side]);
    // triangle numbers shift when points come or go, and the selected point may not exist in this shape
    if (entry.before.triangles.length !== entry.after.triangles.length) {
      selectedTriangles.clear();
    }
    if (selected !== null && selected.index >= entry[side].points.length) {
      selected = null;
    }
    refresh();
  };
  const undo = (): void => {
    if (read() !== null) {
      step(undoStack, redoStack, 'before');
    }
  };
  const redo = (): void => {
    if (read() !== null) {
      step(redoStack, undoStack, 'after');
    }
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (read() === null || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') {
      return;
    }
    event.preventDefault();
    if (event.shiftKey) {
      redo();
    } else {
      undo();
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', endStroke);
  canvas.addEventListener('pointerleave', hidePreview);
  window.addEventListener('keydown', onKeyDown);

  return {
    /** Call after `read` switched to another net (or to none). */
    retarget: (): void => {
      selected = null;
      selectedTriangles.clear();
      wire?.removeFromParent();
      wire = null;
      const drawn = geometry();
      if (drawn !== null) {
        // shares the drawn geometry, so it lies exactly on the surface
        wire = new THREE.Mesh(drawn, wireMaterial);
        anchor.add(wire);
      }
      refresh();
    },
    setTool: (next: MeshEditTool): void => {
      tool = next;
      refused = false;
      selected = null;
      selectedTriangles.clear();
      refresh();
    },
    /** The color of the next paint stroke; selected triangles get it at once. */
    setBrush: (color: C): void => {
      brush = color;
      const before = read();
      if (before !== null && selectedTriangles.size > 0) {
        paint(selectedTriangles);
        record(before, read() ?? before);
        onChange();
      }
    },
    deletePoint: (): void => {
      const before = read();
      if (before === null || selected === null) {
        return;
      }
      const after = deleteMeshPoint<P, T, N>(before, rules, selected.index);
      if (after !== null) {
        selected = null;
        selectedTriangles.clear();
      }
      change(before, after);
    },
    /** Flips the edge shared by the two selected triangles; they stay selected, so it can be flipped back. */
    flipEdge: (): void => {
      const before = read();
      if (before === null || selectedTriangles.size !== 2) {
        return;
      }
      const [first, second] = selectedTriangles;
      change(before, flipMeshEdge<P, T, N>(before, rules, first, second));
    },
    clearSelection: (): void => {
      selectedTriangles.clear();
      refresh();
    },
    setSoftRadius: (radiusM: number): void => {
      softRadiusM = radiusM;
    },
    undo,
    redo,
    /** Forgets history of nets that were swapped for others; `current` also drops the selection. */
    forget: (replaced: (net: N) => boolean, current: boolean): void => {
      for (const stack of [undoStack, redoStack]) {
        stack.splice(0, stack.length, ...stack.filter(({ before }) => !replaced(before)));
      }
      if (current) {
        selected = null;
        selectedTriangles.clear();
      }
      refresh();
    },
    /** Redraws markers and gizmo after the net was changed from outside. */
    refresh,
    focusSelection: (): void => {
      if (selected !== null) {
        orbitPivot.copy(dummy.position);
      }
    },
    state: () => ({
      editing: read() !== null,
      tool,
      refused,
      hasSelection: selected !== null,
      selectedTriangles: selectedTriangles.size,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0
    }),
    frame: (): void => {
      handles.frame(camera.position);
    },
    dispose: (): void => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', endStroke);
    canvas.removeEventListener('pointerleave', hidePreview);
      window.removeEventListener('keydown', onKeyDown);
      gizmo.dispose();
      gizmoHelper.removeFromParent();
      dummy.removeFromParent();
      // the geometry belongs to the drawn mesh
      wire?.removeFromParent();
      wireMaterial.dispose();
      handles.dispose();
      highlight.dispose();
    }
  };
}
