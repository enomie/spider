/**
 * Looks of body nodes other than an ellipsoid: the unit sphere, bent out of shape. Only what is drawn changes,
 * the creature walks and collides with its sizes.
 */
import { MathUtils, SphereGeometry, Vector3 } from 'three';
import type { BodyShape } from '../../shared/creature-definition';

const bump = (value: number, centre: number, width: number): number => Math.exp(-(((value - centre) / width) ** 2));

/**
 * segment rings of a gaster: distance in shares of half the length, how far they lean back toward belly and back, the
 * share taken by the rear edge, and how far a ring stands over the one behind, as a share of the radius
 */
export const TERGITES = { period: 0.34, lean: 0.12, share: 0.13, step: 0.085 };
/** rings of vertices along a shape with edges or folds */
const DETAIL = 144;

/** 0..1: how far a point of the gaster stands out. Each ring rises to its rear edge and drops onto the next one. */
export function tergiteRise(y: number, z: number): number {
  const along = (z + Math.abs(y) * TERGITES.lean) / TERGITES.period;
  const f = along - Math.floor(along);
  const rise = f < TERGITES.share ? MathUtils.smoothstep(f, 0, TERGITES.share) : (1 - (f - TERGITES.share) / (1 - TERGITES.share)) ** 2;
  // the front, at the waist, stays smooth
  return rise * (1 - MathUtils.smoothstep(z, 0.4, 0.55));
}

/** the eye mound of a turret: its direction from the middle, its width and how far it stands out */
const MOUND = { at: new Vector3(0, 0.9, 0.44).normalize(), width: 0.17, height: 0.62 };
/** folds across the back of a turret: where they run along the body; the first parts the front from the rear */
const FOLDS = { at: [0.12, -0.14, -0.4, -0.64], width: 0.05, height: 0.085, groove: 0.07 };

/** teeth along each front side of a carapace: between these places along the body, and how far they stand out */
const TEETH = { from: 0.08, to: 0.83, count: 5, height: 0.2 };
/** the three points between the eyes of a carapace: places across, width and reach */
const FRONT_LOBES = { at: [-0.2, 0, 0.2], width: 0.07, reach: 0.11 };

/** Moves a point of the unit sphere to its place on the shape; changes and returns `point`. */
export function shapePoint(shape: BodyShape, point: Vector3): Vector3 {
  const { x, y, z } = point;
  if (shape === 'head') {
    // wide at the back, narrowing to the mouth
    const front = MathUtils.smoothstep(z, -0.4, 1);
    return point.set(x * (1.12 - 0.55 * front), y * (1.05 - 0.3 * front), z);
  }
  if (shape === 'thorax') {
    const humps = 0.45 + 0.72 * bump(z, 0.44, 0.3) + 0.55 * bump(z, -0.52, 0.26);
    const waist = 1 - 0.22 * bump(z, -0.08, 0.22);
    return point.set(x * (0.78 + 0.3 * MathUtils.smoothstep(z, -0.8, 0.6)) * waist, y > 0 ? y * humps : y * 0.85, z * 1.05);
  }
  if (shape === 'scale') {
    const top = Math.max(0, y);
    return point.set(x * (1 - 0.2 * top), y > 0 ? y * 2.4 : y * 0.7, z * 0.3);
  }
  if (shape === 'dome') {
    // full round top, flattened belly
    return point.set(x * 1.04, y > 0 ? y * 1.08 : y * 0.62, z);
  }
  if (shape === 'pod') {
    // a rounded box that narrows upward and leans back
    const boxy = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.7;
    const narrow = 1 - 0.22 * MathUtils.smoothstep(y, -0.2, 1);
    return point.set(boxy(x) * 0.92 * narrow, boxy(y) * 0.95 + 0.18, boxy(z) * 0.88 * narrow - 0.1 * MathUtils.smoothstep(y, -0.5, 1));
  }
  if (shape === 'plate') {
    // squared off, flat-bellied, the rear edge standing up over the plate behind
    const boxy = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.75;
    const back = MathUtils.smoothstep(-z, -0.6, 0.8);
    return point.set(boxy(x) * (0.94 + 0.08 * back), y > 0 ? y * (0.78 + 0.34 * back) : y * 0.6, boxy(z));
  }
  if (shape === 'shield') {
    // a trapezoid seen from above, with a flat back
    const boxy = (value: number, power: number): number => Math.sign(value) * Math.abs(value) ** power;
    const taper = 1.08 - 0.36 * MathUtils.smoothstep(z, -0.7, 0.9);
    return point.set(boxy(x, 0.75) * taper, y > 0 ? y ** 1.3 * 0.9 : y * 0.7, boxy(z, 0.7));
  }
  if (shape === 'carapace') {
    // broad in front, drawn in toward the rear, a low back with soft mounds and a flat belly
    const wide = 0.72 + 0.36 * MathUtils.smoothstep(z, -0.75, 0.45);
    const along = (z - TEETH.from) / (TEETH.to - TEETH.from);
    // each tooth rises toward the front and drops back sharply
    const f = along * TEETH.count - Math.floor(along * TEETH.count);
    const tooth = along > 0 && along < 1 ? (f < 0.75 ? MathUtils.smoothstep(f, 0, 0.75) : 1 - MathUtils.smoothstep(f, 0.75, 1)) * TEETH.height : 0;
    const margin = bump(y, 0, 0.22);
    const lobes = FRONT_LOBES.at.reduce((sum, at) => sum + bump(x, at, FRONT_LOBES.width), 0) * FRONT_LOBES.reach;
    const mounds = bump(x, 0, 0.22) * bump(z, -0.1, 0.3) * 0.14 + (bump(x, 0.5, 0.2) + bump(x, -0.5, 0.2)) * bump(z, 0.1, 0.35) * 0.1;
    const front = MathUtils.smoothstep(z, 0.6, 0.95) * margin;
    return point.set(x * wide * (1 + tooth * margin), y > 0 ? y * (0.8 + mounds) : y * 0.6, z + lobes * front);
  }
  if (shape === 'crest') {
    // a head shield narrowing to the mouth, its midline swept back and up into a point
    const ridge = bump(x, 0, 0.34);
    const sweep = MathUtils.smoothstep(-z, -0.2, 0.9) * ridge * MathUtils.smoothstep(y, -0.2, 0.6);
    const wide = 1.1 - 0.55 * MathUtils.smoothstep(z, -0.1, 1);
    return point.set(x * wide, (y > 0 ? y * (0.85 + 0.25 * ridge) : y * 0.75) + 0.9 * sweep, z - 0.7 * sweep);
  }
  if (shape === 'turret') {
    const onBack = MathUtils.smoothstep(y, 0, 0.5);
    const folds = FOLDS.at.reduce((sum, at) => sum + bump(z, at, FOLDS.width), 0) * FOLDS.height;
    const parting = bump(z, FOLDS.at[0]! + 2 * FOLDS.width, FOLDS.width) * FOLDS.groove;
    const mound = Math.exp(-(point.distanceToSquared(MOUND.at) / MOUND.width ** 2)) * MOUND.height;
    const size = 1 + (folds - parting) * onBack + mound;
    return point.set(x * size, (y > 0 ? y : y * 0.85) * size, z * size);
  }
  const rear = Math.max(0, -z);
  const slim = 1 - 0.3 * rear ** 3;
  const long = z < 0 ? z * (1 + 0.16 * rear ** 2) : z;
  const wide = slim * (1 + TERGITES.step * tergiteRise(y * slim, long));
  return point.set(x * wide, y * wide - 0.28 * rear ** 2, long);
}

export function createBodyGeometry(shape: BodyShape): SphereGeometry {
  const geometry = new SphereGeometry(1, shape === 'carapace' ? 64 : 32, shape === 'gaster' || shape === 'turret' || shape === 'carapace' ? DETAIL : 24);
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
