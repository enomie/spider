/** A body net drawn in the editor: both halves, unbound, in the colors of its triangles. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute } from 'three/tsl';
import { createBodyGlow, setGlowAttribute } from '../render/skeleton/body-glow';
import { hexOf, type FigureColors, type StatusState } from '../shared/skeleton/body-palette';
import { netPositions } from './net-geometry';
import type { BodyNet } from '../shared/skeleton/body-net-types';

/** how solid the parts not being edited are */
const SEEN_THROUGH = 0.2;

export function createNetMesh(isSeenThrough = false) {
  const material = new MeshStandardNodeMaterial({
    roughness: 0.8, flatShading: true, side: DoubleSide,
    transparent: isSeenThrough, opacity: isSeenThrough ? SEEN_THROUGH : 1, depthWrite: !isSeenThrough,
  });
  const glow = createBodyGlow(material, attribute<'vec3'>('color', 'vec3'));
  const mesh = new Mesh(new BufferGeometry(), material);
  const color = new Color();
  return {
    mesh,
    /** the same number of triangles rewrites the geometry, else it is replaced */
    draw(net: BodyNet, figure: FigureColors): void {
      const positions = netPositions(net);
      const current = mesh.geometry.getAttribute('position') as BufferAttribute | undefined;
      if (current?.array.length === positions.length) {
        current.copyArray(positions);
        current.needsUpdate = true;
      } else {
        mesh.geometry.dispose();
        mesh.geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
      }
      mesh.geometry.setAttribute(
        'color',
        new Float32BufferAttribute(
          net.triangles.flatMap(([, , , name]) => {
            color.setHex(hexOf(name, figure));
            // both faces of a stored triangle, three corners each
            return Array.from({ length: 6 }, () => [color.r, color.g, color.b]).flat();
          }),
          3,
        ),
      );
      // both faces of a stored triangle, three corners each
      setGlowAttribute(mesh.geometry, net.triangles.map((t) => t[3]), 6);
      mesh.geometry.computeVertexNormals();
      // picking rays use the bounds
      mesh.geometry.computeBoundingSphere();
    },
    setStatus(state: StatusState): void {
      glow.set(state);
    },
    dispose(): void {
      mesh.geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}
