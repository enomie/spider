// src/mesh-edit/mesh-point-handles.ts
// Clickable markers on every point of a shape, in a mirrored one on both halves. Locked points are red and not clickable.
import * as THREE from 'three/webgpu';

/** Marker radius per metre of camera distance. */
const SIZE_PER_DISTANCE = 0.0028;
const PICK_RADIUS_PX = 10;
/** A marker this far behind the surface under the mouse still counts as visible. */
const HIDDEN_TOLERANCE_M = 0.012;
const FREE = new THREE.Color('#ffffff');
const LOCKED = new THREE.Color('#e02020');
const SELECTED = new THREE.Color('#ffb000');
const NEW_ON_FACE = '#20d0ff';
const NEW_ON_EDGE = '#ff30d0';

/** A marker: point `index` of the shape, on the stored side (+1) or on the mirrored one (-1). */
export type MeshPointHandle = { index: number; side: 1 | -1 };

export type MeshHandlePoint = { p: readonly [number, number, number]; locked?: boolean };

/** `onTop`: control points off the surface, drawn and clickable through it. */
export function createMeshPointHandles(parent: THREE.Object3D, { onTop = false, mirrored = true } = {}) {
  const geometry = new THREE.OctahedronGeometry(1);
  const material = new THREE.MeshBasicMaterial({ depthTest: !onTop, transparent: onTop });
  const sizePerDistance = onTop ? SIZE_PER_DISTANCE * 2 : SIZE_PER_DISTANCE;
  let mesh: THREE.InstancedMesh | null = null;
  let handles: (MeshPointHandle & { locked: boolean; position: THREE.Vector3 })[] = [];
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const projected = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  // where a new point would land; drawn through the surface so it is never half buried
  const previewMaterial = new THREE.MeshBasicMaterial({ depthTest: false, transparent: true });
  const previewMesh = new THREE.Mesh(geometry, previewMaterial);
  previewMesh.visible = false;
  previewMesh.renderOrder = 2;
  parent.add(previewMesh);

  const remove = (): void => {
    mesh?.removeFromParent();
    mesh?.dispose();
    mesh = null;
    handles = [];
  };

  return {
    /** Markers for these points; `null` removes them. */
    show: (points: readonly MeshHandlePoint[] | null, selected: MeshPointHandle | null): void => {
      const count = handles.length;
      handles = (points ?? []).flatMap(({ p: [x, y, z], locked = false }, index) => {
        const sides: (1 | -1)[] = !mirrored || x === 0 ? [1] : [1, -1];
        return sides.map((side) => ({ index, side, locked, position: new THREE.Vector3(x * side, y, z) }));
      });
      if (handles.length === 0) {
        remove();
        return;
      }
      if (mesh === null || count !== handles.length) {
        mesh?.removeFromParent();
        mesh?.dispose();
        mesh = new THREE.InstancedMesh(geometry, material, handles.length);
        mesh.frustumCulled = false;
        mesh.renderOrder = onTop ? 1 : 0;
        parent.add(mesh);
      }
      handles.forEach((handle, i) => {
        const isSelected = handle.index === selected?.index;
        mesh?.setColorAt(i, isSelected ? SELECTED : handle.locked ? LOCKED : FREE);
      });
      if (mesh.instanceColor !== null) {
        mesh.instanceColor.needsUpdate = true;
      }
    },
    /** Marker of a point not added yet, colored by where it lands; `null` hides it. */
    preview: (point: { p: readonly [number, number, number]; side: 1 | -1; onEdge: boolean } | null): void => {
      previewMesh.visible = point !== null;
      if (point !== null) {
        const [x, y, z] = point.p;
        previewMesh.position.set(x * point.side, y, z);
        previewMaterial.color.set(point.onEdge ? NEW_ON_EDGE : NEW_ON_FACE);
      }
    },
    /** Keeps the markers the same size on screen. */
    frame: (eye: THREE.Vector3): void => {
      previewMesh.scale.setScalar(previewMesh.position.distanceTo(eye) * sizePerDistance * 2);
      if (mesh === null) {
        return;
      }
      for (let i = 0; i < handles.length; i += 1) {
        const { position } = handles[i];
        scale.setScalar(position.distanceTo(eye) * sizePerDistance);
        mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    /** The free marker nearest to the viewer under the mouse; a `surface` hides the markers behind it. */
    pick: (
      mouse: { x: number; y: number },
      canvas: HTMLCanvasElement,
      camera: THREE.PerspectiveCamera,
      surface: THREE.Object3D | null
    ): MeshPointHandle | null => {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((mouse.x - rect.left) / rect.width) * 2 - 1,
        1 - ((mouse.y - rect.top) / rect.height) * 2
      );
      raycaster.setFromCamera(ndc, camera);
      const surfaceHit = surface === null ? undefined : raycaster.intersectObject(surface, false).at(0);
      const limit = (surfaceHit?.distance ?? Infinity) + HIDDEN_TOLERANCE_M;
      let best: MeshPointHandle | null = null;
      let bestDistance = limit;
      for (const { index, side, locked, position } of handles) {
        if (locked) {
          continue;
        }
        projected.copy(position).project(camera);
        const dx = ((projected.x - ndc.x) * rect.width) / 2;
        const dy = ((projected.y - ndc.y) * rect.height) / 2;
        const distance = position.distanceTo(camera.position);
        if (Math.hypot(dx, dy) <= PICK_RADIUS_PX && distance < bestDistance) {
          best = { index, side };
          bestDistance = distance;
        }
      }
      return best;
    },
    dispose: (): void => {
      remove();
      previewMesh.removeFromParent();
      previewMaterial.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}
