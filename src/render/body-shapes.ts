/**
 * Looks of body nodes other than an ellipsoid: the unit sphere, bent out of shape. Only what is drawn changes,
 * the creature walks and collides with its sizes.
 */
import { SphereGeometry, Vector3 } from 'three';
import type { BodyShape } from '../shared/creature-definition';

/** 0 below `from`, 1 above `to` */
const ramp = (value: number, from: number, to: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const bump = (value: number, centre: number, width: number): number => Math.exp(-(((value - centre) / width) ** 2));

/** Moves a point of the unit sphere to its place on the shape; changes and returns `point`. */
export function shapePoint(shape: BodyShape, point: Vector3): Vector3 {
  const { x, y, z } = point;
  if (shape === 'head') {
    // wide at the back, narrowing to the mouth
    const front = ramp(z, -0.4, 1);
    return point.set(x * (1.12 - 0.55 * front), y * (1.05 - 0.3 * front), z);
  }
  if (shape === 'thorax') {
    const humps = 0.45 + 0.72 * bump(z, 0.44, 0.3) + 0.55 * bump(z, -0.52, 0.26);
    const waist = 1 - 0.22 * bump(z, -0.08, 0.22);
    return point.set(x * (0.78 + 0.3 * ramp(z, -0.8, 0.6)) * waist, y > 0 ? y * humps : y * 0.85, z * 1.05);
  }
  if (shape === 'scale') {
    const top = Math.max(0, y);
    return point.set(x * (1 - 0.2 * top), y > 0 ? y * 2.4 : y * 0.7, z * 0.3);
  }
  if (shape === 'plate') {
    // squared off, flat-bellied, the rear edge standing up over the plate behind
    const boxy = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.75;
    const back = ramp(-z, -0.6, 0.8);
    return point.set(boxy(x) * (0.94 + 0.08 * back), y > 0 ? y * (0.78 + 0.34 * back) : y * 0.6, boxy(z));
  }
  if (shape === 'shield') {
    // a trapezoid seen from above, with a flat back
    const boxy = (value: number, power: number): number => Math.sign(value) * Math.abs(value) ** power;
    const taper = 1.08 - 0.36 * ramp(z, -0.7, 0.9);
    return point.set(boxy(x, 0.75) * taper, y > 0 ? y ** 1.3 * 0.9 : y * 0.7, boxy(z, 0.7));
  }
  const rear = Math.max(0, -z);
  const slim = 1 - 0.3 * rear ** 3;
  return point.set(x * slim, y * slim - 0.28 * rear ** 2, z < 0 ? z * (1 + 0.16 * rear ** 2) : z);
}

export function createBodyGeometry(shape: BodyShape): SphereGeometry {
  const geometry = new SphereGeometry(1, 32, 24);
  // the poles of the sphere go to front and rear, where the shapes need their points
  geometry.rotateX(Math.PI / 2);
  const positions = geometry.getAttribute('position');
  const point = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    shapePoint(shape, point.fromBufferAttribute(positions, i));
    positions.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  // the sphere has two vertices along its seam: give both the same normal, or the seam shows
  const normals = geometry.getAttribute('normal');
  const sums = new Map<string, Vector3>();
  const keyOf = (i: number): string => [positions.getX(i), positions.getY(i), positions.getZ(i)].map((v) => v.toFixed(4)).join();
  for (let i = 0; i < positions.count; i++) {
    const key = keyOf(i);
    const sum = sums.get(key) ?? new Vector3();
    sums.set(key, sum.add(point.fromBufferAttribute(normals, i)));
  }
  for (let i = 0; i < positions.count; i++) {
    point.copy(sums.get(keyOf(i))!).normalize();
    normals.setXYZ(i, point.x, point.y, point.z);
  }
  return geometry;
}
