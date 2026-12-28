// src/mesh-edit/mesh-face-highlight.ts
// Overlay on the selected triangles.
import * as THREE from 'three/webgpu';

export function createMeshFaceHighlight(parent: THREE.Object3D, facesPerTriangle: number) {
  const material = new THREE.MeshBasicMaterial({
    color: '#ffb000',
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  let mesh: THREE.Mesh | null = null;

  const clear = (): void => {
    mesh?.removeFromParent();
    mesh?.geometry.dispose();
    mesh = null;
  };

  return {
    /** `source` is non-indexed; triangle `i` is drawn as the `facesPerTriangle` faces from `i * facesPerTriangle` on. */
    show: (source: THREE.BufferGeometry | null, triangles: ReadonlySet<number>): void => {
      clear();
      if (source === null || triangles.size === 0) {
        return;
      }
      const from = source.getAttribute('position').array;
      const floatsPerTriangle = facesPerTriangle * 3 * 3;
      const positions = new Float32Array(triangles.size * floatsPerTriangle);
      let offset = 0;
      for (const index of triangles) {
        positions.set(from.slice(index * floatsPerTriangle, (index + 1) * floatsPerTriangle), offset);
        offset += floatsPerTriangle;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      mesh = new THREE.Mesh(geometry, material);
      parent.add(mesh);
    },
    dispose: (): void => {
      clear();
      material.dispose();
    }
  };
}
