/**
 * The base body of a skeleton animal: one closed triangle net around its segments, each point bound to them by bone
 * weights. Only the left half (x >= 0) is kept, the right one is its mirror image. No scene, no physics.
 *
 * The trunk, neck, head, legs and tail are one smoothly joined volume, so shoulders and hips have no seams. Fingers,
 * toes and thumbs are too thin for that and are closed tubes of their own.
 */
import { Line3, Vector3 } from 'three';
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
const DIGIT_NAME = /(Digit|Tips|Middle)\d*$|^(hindThumb|thumb)(Tip|Middle)?$/;
/** by its name, or as the base of a toe: the bone a `Tips` segment of its own name hangs on */
function findDigits(segments: readonly Segment[]): (segment: Segment) => boolean {
  const names = new Set(segments.map(({ definition }) => definition.name));
  return ({ definition: { name } }) => DIGIT_NAME.test(name) || names.has(`${name}Tips`);
}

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
  const along = Math.min(1, Math.max(0, (x * axis.x + y * axis.y + z * axis.z) / (axis.lengthSq() || 1)));
  return Math.hypot(x - axis.x * along, y - axis.y * along, z - axis.z * along) - (near + (far - near) * along);
}

/** smallest of the distances, with a fillet where two come close */
function join(a: number, b: number, blend = BLEND): number {
  const share = Math.max(blend - Math.abs(a - b), 0) / blend;
  return Math.min(a, b) - share * share * blend * 0.25;
}

/** a form no bone gives, such as a brow: a tapered capsule in the pose the net is made in, x >= 0 */
export interface BodyForm {
  from: readonly [number, number, number];
  to: readonly [number, number, number];
  radius: readonly [from: number, to: number];
  /** cut out of the volume instead of added to it */
  isHollow?: boolean;
}

/** forms melt in less than bones, or they would be smoothed away */
const FORM_BLEND = 0.012;

export interface BodyNetOptions {
  /** share of the usual grid cell; smaller shows finer forms */
  detail?: number;
  forms?: readonly BodyForm[];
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

/** a tip wider than its root ends in a toe pad, as a gecko's does */
const isPad = ({ definition: { thickness } }: Segment) => thickness[1] > thickness[0];
/** the toe that carries a pad is this much thinner than its bone, so the pads stand apart */
const SLENDER = 0.7;
/** rings of a pad: share of the length, then width and height as shares of the end's radius */
const PAD = [
  [0.3, 1, 0.55],
  [0.65, 1.35, 0.5],
  [1, 1.15, 0.4],
  [1.2, 0.6, 0.25],
] as const;

/** a closed tube with few sides along one digit, bound to it alone; `slim` thins one that carries a pad */
function addTube(
  points: BodyNetPoint[],
  triangles: [number, number, number][],
  pose: SegmentPose,
  segment: Segment,
  index: number,
  slim: number,
): void {
  const [near, thick] = segment.definition.thickness;
  const isTip = /Tip/.test(segment.definition.name);
  // a claw tip narrows as on the bones, so the claw drawn on it stands out
  const far = isTip ? thick * TIP : thick;
  // a pad lies flat: the axis across the tube that points more up or down is its height
  const isHighX = Math.abs(new Vector3(1, 0, 0).applyQuaternion(pose.orientation).y) > Math.abs(new Vector3(0, 0, 1).applyQuaternion(pose.orientation).y);
  const rings: readonly (readonly [along: number, x: number, z: number])[] = isPad(segment)
    ? [
        [0, near * SLENDER, near * SLENDER],
        ...PAD.map(([along, width, height]) => [along, thick * (isHighX ? height : width), thick * (isHighX ? width : height)] as const),
      ]
    : [
        [0, near * slim, near * slim],
        [1, far * slim, far * slim],
      ];
  const base = points.length;
  const add = (at: Vector3) => points.push({ p: [at.x, at.y, at.z], w: [[index, 1]] });
  const axis = new Vector3().subVectors(pose.end, pose.start);
  const centerOf = (along: number) => pose.start.clone().addScaledVector(axis, along);
  for (const [along, x, z] of rings) {
    for (let k = 0; k < DIGIT_SIDES; k++) {
      const angle = (k / DIGIT_SIDES) * Math.PI * 2;
      add(new Vector3(Math.cos(angle) * x, 0, Math.sin(angle) * z).applyQuaternion(pose.orientation).add(centerOf(along)));
    }
  }
  const startCap = add(pose.start) - 1;
  const endCap = add(centerOf(rings.at(-1)![0])) - 1;
  const last = base + (rings.length - 1) * DIGIT_SIDES;
  for (let k = 0; k < DIGIT_SIDES; k++) {
    const next = (k + 1) % DIGIT_SIDES;
    triangles.push([startCap, base + k, base + next], [endCap, last + next, last + k]);
    for (let ring = base; ring < last; ring += DIGIT_SIDES) {
      const [a, b, c, d] = [ring + k, ring + next, ring + DIGIT_SIDES + next, ring + DIGIT_SIDES + k];
      // the tube runs along +y, the angle from +x to +z
      triangles.push([a, c, b], [a, d, c]);
    }
  }
}

/** a finger folded back under the hand, as a knuckle walker carries it */
const CURLED = -0.9;
/** radius of such a finger as a share of its bone's, so four stand side by side */
const FOLDED = 0.82;

/**
 * A folded finger as one tube: forward over the knuckle along the hand bone it hangs on, then back under it. The bones
 * lie on top of each other there, so the way out runs above them and the way back below, or neither would show.
 */
function addKnuckleFinger(
  points: BodyNetPoint[],
  triangles: [number, number, number][],
  poses: readonly SegmentPose[],
  segments: readonly Segment[],
  index: number,
): void {
  const segment = segments[index]!;
  const hand = segment.parent;
  const tip = segments.findIndex((s) => s.parent === index);
  const radius = segment.definition.thickness[0] * FOLDED;
  const along = new Vector3().subVectors(poses[hand]!.end, poses[hand]!.start);
  const up = new Vector3(0, 1, 0).projectOnPlane(along.clone().normalize()).normalize();
  const across = new Vector3().crossVectors(up, along).normalize();
  const knuckle = poses[index]!.start;
  const lift = (at: Vector3, height: number) => at.clone().addScaledVector(up, height * radius);
  // center, width, height, the bone it follows
  const rings: [Vector3, number, number, number][] = [
    [lift(knuckle.clone().sub(along), 0.8), 1, 0.9, hand],
    [lift(knuckle, 0.8), 1.1, 1, hand],
    [knuckle.clone().addScaledVector(along.clone().normalize(), radius), 1, 1.1, index],
    [lift(knuckle, -0.9), 1, 0.9, index],
    [lift(poses[index]!.end, -1), 0.9, 0.8, index],
    [lift(poses[tip]!.end, -0.9), 0.6, 0.5, tip],
  ];
  const base = points.length;
  const add = (at: Vector3, bone: number) => points.push({ p: [at.x, at.y, at.z], w: [[bone, 1]] });
  rings.forEach(([center, width, height, bone], i) => {
    // each ring stands square to the way through it
    const way = new Vector3().subVectors(rings[Math.min(i + 1, rings.length - 1)]![0], rings[Math.max(i - 1, 0)]![0]).normalize();
    const side = new Vector3().crossVectors(way, across).normalize();
    for (let k = 0; k < DIGIT_SIDES; k++) {
      const angle = (k / DIGIT_SIDES) * Math.PI * 2;
      add(center.clone().addScaledVector(across, Math.cos(angle) * width * radius).addScaledVector(side, Math.sin(angle) * height * radius), bone);
    }
  });
  const startCap = add(rings[0]![0], hand) - 1;
  const endCap = add(rings.at(-1)![0], tip) - 1;
  const last = base + (rings.length - 1) * DIGIT_SIDES;
  // the angle turns from `across` to `side`, and the way runs along across x side
  for (let k = 0; k < DIGIT_SIDES; k++) {
    const next = (k + 1) % DIGIT_SIDES;
    triangles.push([startCap, base + next, base + k], [endCap, last + k, last + next]);
    for (let ring = base; ring < last; ring += DIGIT_SIDES) {
      const [a, b, c, d] = [ring + k, ring + next, ring + DIGIT_SIDES + next, ring + DIGIT_SIDES + k];
      triangles.push([a, b, c], [a, c, d]);
    }
  }
}

export function createBodyNet(segments: readonly Segment[], poses: readonly SegmentPose[], { detail = 1, forms = [] }: BodyNetOptions = {}): BodyNet {
  // a small skeleton gets a finer grid, so it is as detailed as a big one
  const trunk = Math.max(...segments.map((s) => s.definition.thickness[0]));
  const cell = CELL * detail * Math.min(1, trunk / 0.21);
  const isDigit = findDigits(segments);
  const direction = (i: number) => new Vector3().subVectors(poses[i]!.end, poses[i]!.start).normalize();
  const isCurled = (segment: Segment, i: number) =>
    isDigit(segment) && segment.parent >= 0 && !isDigit(segments[segment.parent]!) && direction(i).dot(direction(segment.parent)) < CURLED;
  // the bone under folded fingers is made of them alone
  const knuckles = new Set(segments.flatMap((segment, i) => (isCurled(segment, i) ? [segment.parent] : [])));
  const isTube = new Set(segments.flatMap((segment, i) => (segment.parent >= 0 && isCurled(segments[segment.parent]!, segment.parent) ? [i] : [])));
  const solid = segments.flatMap((segment, index) => (isEye(segment) || isDigit(segment) || knuckles.has(index) ? [] : [{ segment, index }]));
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
  const shapes = forms.map(({ from, to, radius: [near, far], isHollow }) => {
    const start = new Vector3(...from);
    return { index: -1, start, axis: new Vector3(...to).sub(start), near, far, isHollow };
  });
  const field = (point: Vector3): number => {
    const bones = capsules.reduce((d, capsule) => join(d, distanceTo(point, capsule)), Infinity);
    return shapes.reduce((d, shape) => (shape.isHollow ? Math.max(d, -distanceTo(point, shape)) : join(d, distanceTo(point, shape), FORM_BLEND)), bones);
  };
  const volume = meshVolume(field, min, max, cell);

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
  /** a thumb set beside its bone starts on that bone's axis, so it does not float */
  const rootInHand = (segment: Segment, i: number): SegmentPose => {
    const pose = poses[i]!;
    const hand = segments[segment.parent];
    if (!hand || isDigit(hand)) return pose;
    const { start, end } = poses[segment.parent]!;
    const onAxis = new Line3(start, end).closestPointToPoint(pose.start, true, new Vector3());
    return onAxis.distanceTo(pose.start) > hand.definition.thickness[1] / 2 ? { ...pose, start: onAxis } : pose;
  };
  segments.forEach((segment, i) => {
    if (segment.sign !== 1 || !isDigit(segment) || isTube.has(i)) return;
    if (isCurled(segment, i)) {
      addKnuckleFinger(points, tubes, poses, segments, i);
      return;
    }
    const carriesPad = segments.some((s) => s.parent === i && isPad(s));
    addTube(points, tubes, rootInHand(segment, i), segment, i, carriesPad ? SLENDER : 1);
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
