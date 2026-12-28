/**
 * The base body of a skeleton animal: one closed triangle net around its segments, each point bound to them by bone
 * weights. Only the left half (x >= 0) is kept, the right one is its mirror image. No scene, no physics.
 *
 * The trunk, neck, head, legs and tail are one smoothly joined volume, so shoulders and hips have no seams. Fingers,
 * toes and thumbs are too thin for that and are closed tubes of their own.
 */
import { Vector3 } from 'three';
import type { BodyColor } from '../../shared/skeleton/body-palette';
import type { Segment, SegmentPose } from './skeleton';

export type BoneWeights = readonly (readonly [segment: number, weight: number])[];

export interface BodyNetPoint {
  /** in the pose the net was made in */
  p: readonly [number, number, number];
  w: BoneWeights;
  /** a point of a seam ring, shared with another part: never moved or deleted */
  isLocked?: boolean;
}

export type BodyTriangle = readonly [number, number, number, BodyColor];

export interface BodyNet {
  points: readonly BodyNetPoint[];
  /** counter-clockwise seen from outside, then the color */
  triangles: readonly BodyTriangle[];
}

/** grid of the joined volume, meters for a skeleton of full size */
const CELL = 0.045;
/** thinner than this share of a cell would fall through the grid */
const THINNEST = 0.7;
/** how far apart two segments still melt into each other, meters */
const BLEND = 0.05;
/** how far past a joint a neighbor still pulls on a point, meters */
const SOFT = 0.035;
const DIGIT_SIDES = 5;
const TIP = 0.55;
/** the color of a net not painted yet */
const PLAIN: BodyColor = 'orange';
const ON_PLANE = 1e-6;

const isEye = ({ definition }: Segment) => definition.name === 'eye';
const isDigit = ({ definition }: Segment) => /(Digit|Tips|Middle)\d*$|^(hindThumb|thumb)(Tip|Middle)?$/.test(definition.name);

interface Capsule {
  index: number;
  start: Vector3;
  axis: Vector3;
  near: number;
  far: number;
}

/** distance to the surface of a tapered capsule, negative inside */
function distanceTo(point: Vector3, { start, axis, near, far }: Capsule): number {
  const x = point.x - start.x;
  const y = point.y - start.y;
  const z = point.z - start.z;
  const along = Math.min(1, Math.max(0, (x * axis.x + y * axis.y + z * axis.z) / axis.lengthSq()));
  return Math.hypot(x - axis.x * along, y - axis.y * along, z - axis.z * along) - (near + (far - near) * along);
}

/** smallest of the distances, with a fillet where two come close */
function join(a: number, b: number): number {
  const share = Math.max(BLEND - Math.abs(a - b), 0) / BLEND;
  return Math.min(a, b) - share * share * BLEND * 0.25;
}

/** segments within two joints of each other; only those share a point, so one leg never drags the other */
function findKin(segments: readonly Segment[]): ReadonlySet<number>[] {
  const next = segments.map((segment, i) => [segment.parent, ...segments.flatMap((s, j) => (s.parent === i ? [j] : []))].filter((j) => j >= 0));
  return segments.map((_, i) => new Set([i, ...next[i]!, ...next[i]!.flatMap((j) => next[j]!)]));
}

function weigh(point: Vector3, capsules: readonly Capsule[], kin: readonly ReadonlySet<number>[]): BoneWeights {
  const distances = capsules.map((capsule) => ({ index: capsule.index, d: distanceTo(point, capsule) }));
  const nearest = distances.reduce((a, b) => (b.d < a.d ? b : a));
  const shares = distances
    .filter(({ index }) => kin[nearest.index]!.has(index))
    .map(({ index, d }) => [index, Math.exp((nearest.d - d) / SOFT)] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .filter(([, share]) => share > 0.02);
  const total = shares.reduce((sum, [, share]) => sum + share, 0);
  return shares.map(([index, share]) => [index, share / total] as const);
}

/** surface nets: one point in every grid cell the surface passes through, one quad across every edge it crosses */
function meshVolume(field: (point: Vector3) => number, min: Vector3, max: Vector3, cell: number) {
  // cells are centered on x = 0, so a column of points lies exactly on the mirror plane
  const half = Math.ceil(Math.max(-min.x, max.x) / cell) + 1;
  const origin = new Vector3(-(half + 0.5) * cell, min.y - cell, min.z - cell);
  const size = [2 * half + 2, Math.ceil((max.y - origin.y) / cell) + 2, Math.ceil((max.z - origin.z) / cell) + 2] as const;
  const at = (x: number, y: number, z: number) => x + size[0] * (y + size[1] * z);
  const values = new Float32Array(size[0] * size[1] * size[2]);
  const point = new Vector3();
  for (let z = 0; z < size[2]; z++) {
    for (let y = 0; y < size[1]; y++) {
      for (let x = 0; x < size[0]; x++) {
        // the same number on both sides of the plane, whatever rounding the grid has
        point.set(Math.abs(x - half - 0.5) * cell, origin.y + y * cell, origin.z + z * cell);
        values[at(x, y, z)] = field(point);
      }
    }
  }
  const points: Vector3[] = [];
  const cells = new Int32Array(values.length).fill(-1);
  for (let z = 0; z < size[2] - 1; z++) {
    for (let y = 0; y < size[1] - 1; y++) {
      for (let x = 0; x < size[0] - 1; x++) {
        const sum = new Vector3();
        let count = 0;
        for (let corner = 0; corner < 8; corner++) {
          const a = [corner & 1, (corner >> 1) & 1, corner >> 2] as const;
          for (let axis = 0; axis < 3; axis++) {
            if (a[axis]) continue;
            const b = [a[0] + +(axis === 0), a[1] + +(axis === 1), a[2] + +(axis === 2)] as const;
            const from = values[at(x + a[0], y + a[1], z + a[2])]!;
            const to = values[at(x + b[0], y + b[1], z + b[2])]!;
            if (from < 0 === to < 0) continue;
            const t = from / (from - to);
            sum.x += a[0] + (b[0] - a[0]) * t;
            sum.y += a[1] + (b[1] - a[1]) * t;
            sum.z += a[2] + (b[2] - a[2]) * t;
            count++;
          }
        }
        if (!count) continue;
        cells[at(x, y, z)] = points.length;
        const vertex = sum.divideScalar(count).add(new Vector3(x, y, z)).multiplyScalar(cell).add(origin);
        if (Math.abs(vertex.x) < cell * 1e-3) vertex.x = 0;
        points.push(vertex);
      }
    }
  }
  const triangles: [number, number, number][] = [];
  const step = [1, size[0], size[0] * size[1]] as const;
  for (let z = 1; z < size[2] - 1; z++) {
    for (let y = 1; y < size[1] - 1; y++) {
      for (let x = 1; x < size[0] - 1; x++) {
        const i = at(x, y, z);
        const isInside = values[i]! < 0;
        for (let axis = 0; axis < 3; axis++) {
          if (values[i + step[axis]!]! < 0 === isInside) continue;
          const u = step[(axis + 1) % 3]!;
          const v = step[(axis + 2) % 3]!;
          const quad = [cells[i - u - v]!, cells[i - v]!, cells[i]!, cells[i - u]!] as const;
          const [a, b, c, d] = isInside ? quad : ([quad[0], quad[3], quad[2], quad[1]] as const);
          triangles.push([a, b, c], [a, c, d]);
        }
      }
    }
  }
  return { points, triangles };
}

/** a closed tube with few sides along one digit, bound to it alone */
function addTube(points: BodyNetPoint[], triangles: [number, number, number][], pose: SegmentPose, segment: Segment, index: number): void {
  const [near, thick] = segment.definition.thickness;
  // a tip narrows as on the bones, so the claw drawn on it stands out
  const far = /Tip/.test(segment.definition.name) ? thick * TIP : thick;
  const base = points.length;
  const add = (at: Vector3) => points.push({ p: [at.x, at.y, at.z], w: [[index, 1]] });
  for (const [end, radius] of [[pose.start, near], [pose.end, far]] as const) {
    for (let k = 0; k < DIGIT_SIDES; k++) {
      const angle = (k / DIGIT_SIDES) * Math.PI * 2;
      add(new Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius).applyQuaternion(pose.orientation).add(end));
    }
  }
  const startCap = add(pose.start) - 1;
  const endCap = add(pose.end) - 1;
  for (let k = 0; k < DIGIT_SIDES; k++) {
    const next = (k + 1) % DIGIT_SIDES;
    const [a, b, c, d] = [base + k, base + next, base + DIGIT_SIDES + next, base + DIGIT_SIDES + k];
    // the tube runs along +y, the angle from +x to +z
    triangles.push([a, c, b], [a, d, c], [startCap, a, b], [endCap, c, d]);
  }
}

export function createBodyNet(segments: readonly Segment[], poses: readonly SegmentPose[]): BodyNet {
  // a small skeleton gets a finer grid, so it is as detailed as a big one
  const trunk = Math.max(...segments.map((s) => s.definition.thickness[0]));
  const cell = CELL * Math.min(1, trunk / 0.21);
  const solid = segments.flatMap((segment, index) => (isEye(segment) || isDigit(segment) ? [] : [{ segment, index }]));
  const capsules: Capsule[] = solid.map(({ segment, index }) => ({
    index,
    start: poses[index]!.start,
    axis: new Vector3().subVectors(poses[index]!.end, poses[index]!.start),
    near: Math.max(segment.definition.thickness[0], cell * THINNEST),
    far: Math.max(segment.definition.thickness[1], cell * THINNEST),
  }));
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = min.clone().negate();
  for (const { start, axis, near, far } of capsules) {
    for (const end of [start, start.clone().add(axis)]) {
      const radius = new Vector3().setScalar(Math.max(near, far) + BLEND);
      min.min(end.clone().sub(radius));
      max.max(end.clone().add(radius));
    }
  }
  const volume = meshVolume((point) => capsules.reduce((d, capsule) => join(d, distanceTo(point, capsule)), Infinity), min, max, cell);

  const kin = findKin(segments);
  const kept = new Map<number, number>();
  const points: BodyNetPoint[] = [];
  volume.points.forEach((point, i) => {
    if (point.x < 0) return;
    kept.set(i, points.length);
    let w = weigh(point, capsules, kin);
    // a point on the plane stands for both sides: its weights are shared with the partner segment
    if (point.x <= ON_PLANE) w = w.filter(([index]) => segments[index]!.sign === 1);
    const total = w.reduce((sum, [, weight]) => sum + weight, 0);
    points.push({ p: [point.x, point.y, point.z], w: w.map(([index, weight]) => [index, weight / total] as const) });
  });
  const triangles = volume.triangles.flatMap((corners) =>
    corners.every((i) => kept.has(i)) ? [[...(corners.map((i) => kept.get(i)!) as [number, number, number]), PLAIN] as const] : [],
  );
  const tubes: [number, number, number][] = [];
  segments.forEach((segment, i) => {
    if (segment.sign === 1 && isDigit(segment)) addTube(points, tubes, poses[i]!, segment, i);
  });
  return { points, triangles: [...triangles, ...tubes.map(([a, b, c]) => [a, b, c, PLAIN] as const)] };
}

/** both halves: the right one mirrored, bound to the segments of that side */
export function mirrorBodyNet({ points, triangles }: BodyNet, segments: readonly Segment[]): BodyNet {
  const partner = segments.map(({ definition, sign }) => {
    const other = segments.findIndex((s) => s.definition === definition && s.sign !== sign);
    return other < 0 ? segments.findIndex((s) => s.definition === definition) : other;
  });
  const all = [...points];
  const twin = points.map(({ p: [x, y, z], w }, i) => {
    if (x <= ON_PLANE) return i;
    return all.push({ p: [-x, y, z], w: w.map(([index, weight]) => [partner[index]!, weight] as const) }) - 1;
  });
  return {
    // a point on the plane follows both sides alike
    points: all.map((point) => {
      if (point.p[0] > ON_PLANE) return point;
      if (point.p[0] < -ON_PLANE) return point;
      const shared = new Map<number, number>();
      for (const [index, weight] of point.w) {
        for (const side of [index, partner[index]!]) shared.set(side, (shared.get(side) ?? 0) + weight / 2);
      }
      const best = [...shared].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = best.reduce((sum, [, weight]) => sum + weight, 0);
      return { p: point.p, w: best.map(([index, weight]) => [index, weight / total] as const) };
    }),
    triangles: [...triangles, ...triangles.map(([a, b, c, color]) => [twin[a]!, twin[c]!, twin[b]!, color] as const)],
  };
}
