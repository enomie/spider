/** Debug view of the body volume: rings and lines around every capsule, three ellipses for every ellipsoid. */
import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, Vector3 } from 'three';
import type { VolumePart } from '../core/body-volume';
import { WORLD_UP } from '../core/math';

const COLOR = 0x5a8cff;
const AROUND = 10;
const MAX_POINTS = 40000;

export function createVolumeView() {
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(MAX_POINTS * 3), 3);
  geometry.setAttribute('position', positions);
  const lines = new LineSegments(geometry, new LineBasicMaterial({ color: COLOR, depthTest: false, transparent: true, opacity: 0.6 }));
  lines.frustumCulled = false;
  const root = new Group().add(lines);
  root.visible = false;

  let count = 0;
  const point = new Vector3();
  const add = (at: Vector3): void => {
    if (count < MAX_POINTS) positions.setXYZ(count++, at.x, at.y, at.z);
  };
  /** an ellipse around `middle` spanned by two half axes */
  const ring = (middle: Vector3, a: Vector3, b: Vector3): void => {
    for (let i = 0; i < AROUND; i++) {
      for (const step of [i, i + 1]) {
        const turn = (2 * Math.PI * step) / AROUND;
        add(point.copy(middle).addScaledVector(a, Math.cos(turn)).addScaledVector(b, Math.sin(turn)));
      }
    }
  };
  const x = new Vector3();
  const y = new Vector3();
  const z = new Vector3();
  const along = new Vector3();

  return {
    root,
    update(parts: readonly VolumePart[]): void {
      count = 0;
      for (const { isPresent, half, position, rotation, from, to, radius } of parts) {
        if (!isPresent) continue;
        if (half) {
          x.set(half.x, 0, 0).applyQuaternion(rotation);
          y.set(0, half.y, 0).applyQuaternion(rotation);
          z.set(0, 0, half.z).applyQuaternion(rotation);
          ring(position, x, y);
          ring(position, y, z);
          ring(position, z, x);
          continue;
        }
        along.subVectors(to, from).normalize();
        x.crossVectors(along, Math.abs(along.y) < 0.9 ? WORLD_UP : z.set(1, 0, 0)).setLength(radius);
        y.crossVectors(along, x).setLength(radius);
        ring(from, x, y);
        ring(to, x, y);
        for (const side of [x, y]) {
          for (const sign of [1, -1]) {
            add(point.copy(from).addScaledVector(side, sign));
            add(point.copy(to).addScaledVector(side, sign));
          }
        }
      }
      positions.needsUpdate = true;
      geometry.setDrawRange(0, count);
    },
  };
}
