/** Wings: a thin see-through membrane with veins; at full beat a faint fan across the stroke instead. */
import { BufferAttribute, BufferGeometry, DoubleSide, SphereGeometry, DynamicDrawUsage, Group, LineBasicMaterial, LineSegments, Mesh, Vector3 } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import type { Creature } from '../../core';
import { STROKE_SAMPLES } from '../../core/wings';
import { backlightGlow } from './decoration';

const DEFAULT_COLOR = 0x8a7560;
const OPACITY = { membrane: 0.32, vein: 0.9, fan: 0.09 };

const triangles = (count: number): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 9), 3).setUsage(DynamicDrawUsage));
  return geometry;
};

const membraneMaterial = (color: number, sunDirection: Vector3): MeshStandardNodeMaterial => {
  const material = new MeshStandardNodeMaterial({ color, roughness: 0.25, transparent: true, depthWrite: false, side: DoubleSide });
  material.emissiveNode = backlightGlow(sunDirection, 1, color);
  return material;
};

export function createWingVisual(creature: Creature, sunDirection: Vector3) {
  const root = new Group();
  const definitions = (creature.definition.wings ?? []).flatMap((wing) => [wing, wing]);

  const parts = definitions.map(({ segments, outline, veins, color = DEFAULT_COLOR }) => {
    const count = segments.length + 1 + outline.length;
    // the membrane fans out from the mount
    const faces = Array.from({ length: count - 2 }, (_, i) => [0, i + 1, i + 2] as const);
    // leading edge and veins
    const edge = segments.map((_, i) => [i, i + 1] as const);
    const lines = [...edge, ...veins.flatMap((vein) => vein.slice(1).map((to, i) => [vein[i]!, to] as const))];
    /** the area each point sweeps about the mount, so the fan is whole also seen along the membrane */
    const sectors = (count - 1) * (STROKE_SAMPLES - 1);

    const membrane = new Mesh(triangles(faces.length), membraneMaterial(color, sunDirection));
    const fan = new Mesh(triangles(faces.length * STROKE_SAMPLES + sectors), membraneMaterial(color, sunDirection));
    const veinGeometry = new BufferGeometry();
    veinGeometry.setAttribute('position', new BufferAttribute(new Float32Array(lines.length * 6), 3).setUsage(DynamicDrawUsage));
    const net = new LineSegments(veinGeometry, new LineBasicMaterial({ color, transparent: true }));
    for (const object of [membrane, fan, net]) {
      object.frustumCulled = false;
      root.add(object);
    }
    return { faces, lines, membrane, fan, net };
  });

  /** one domed half shell: from the front inner corner outward and backward, in shares of its size */
  const shells = (creature.definition.wingCases ?? []).flatMap(({ size: [width, height, length], color = DEFAULT_COLOR }) =>
    ([1, -1] as const).map((side) => {
      const geometry = new SphereGeometry(1, 24, 10, Math.PI / 2, Math.PI, 0, Math.PI / 2);
      geometry.translate(0, 0, -1).scale(width * side, height, length / 2);
      const material = new MeshStandardNodeMaterial({ color, roughness: 0.35, side: DoubleSide });
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = true;
      root.add(mesh);
      return mesh;
    }),
  );

  const write = (geometry: BufferGeometry, points: readonly Vector3[]): void => {
    const positions = geometry.getAttribute('position');
    points.forEach(({ x, y, z }, i) => positions.setXYZ(i, x, y, z));
    positions.needsUpdate = true;
  };

  const update = (): void => {
    shells.forEach((mesh, i) => {
      mesh.position.copy(creature.pose.wingCases[i]!.position);
      mesh.quaternion.copy(creature.pose.wingCases[i]!.orientation);
    });
    parts.forEach(({ faces, lines, membrane, fan, net }, i) => {
      const { points, samples, blur } = creature.pose.wings[i]!;
      const corners = (from: readonly Vector3[]) => faces.flatMap((face) => face.map((j) => from[j]!));
      membrane.visible = net.visible = blur < 1;
      membrane.material.opacity = OPACITY.membrane * (1 - blur);
      net.material.opacity = OPACITY.vein * (1 - blur);
      if (membrane.visible) {
        write(membrane.geometry, corners(points));
        membrane.geometry.computeVertexNormals();
        write(net.geometry, lines.flatMap((line) => line.map((j) => points[j]!)));
      }
      fan.visible = blur > 0;
      fan.material.opacity = OPACITY.fan * blur;
      if (!fan.visible) return;
      const sectors = samples.slice(1).flatMap((next, k) =>
        next.slice(1).flatMap((point, j) => [samples[k]![0]!, samples[k]![j + 1]!, point]),
      );
      write(fan.geometry, [...samples.flatMap(corners), ...sectors]);
      fan.geometry.computeVertexNormals();
    });
  };

  return {
    root,
    update,
    dispose(): void {
      for (const { geometry, material } of shells) {
        geometry.dispose();
        material.dispose();
      }
      for (const { membrane, fan, net } of parts) {
        for (const { geometry, material } of [membrane, fan, net]) {
          geometry.dispose();
          material.dispose();
        }
      }
    },
  };
}
