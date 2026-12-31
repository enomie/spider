/**
 * A hand as one surface from the wrist ring to the finger tips: a palm, four fingers and a thumb, all six-sided. At
 * the knuckles neighbouring fingers share a side point, so the palm runs into them without a seam. Left side only.
 */
import { Quaternion, Vector3 } from 'three';
import { wrapAngle } from '../math';
import type { BodyNetPoint, BoneWeights } from '../../shared/skeleton/body-net-types';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

export interface HandNet {
  /** the wrist ring first, in the order given */
  points: BodyNetPoint[];
  triangles: [number, number, number][];
}

const FINGERS = 4;
/** fingers that turn back further than this against their knuckle bone are folded under it, as a knuckle walker's */
const FOLDED = -0.9;
/** folded bones lie on each other: how far the upper one is lifted and the lower one dropped, against their radius */
const FOLD_APART = { over: 0.8, under: 0.9, front: 0.3 } as const;
/** half span of the knuckles and thickness of the hand bone the palm above is measured on, meters */
const PALM_OF = { span: 0.0355, thickness: 0.028 } as const;
/** corners of a section, counted from the thumb side over the back of the hand: across, up */
const HEXAGON = [[1, 0], [0.5, 1], [-0.5, 1], [-1, 0], [-0.5, -1], [0.5, -1]] as const;
/** a finger clear of the palm, as a share of its bone's radius: narrower than high, so that fingers do not touch */
const SLIM = { across: 0.78, up: 0.9 } as const;
/** how far before and after a joint its two rings stand, as a share of the radius there */
const JOINT = 0.6;
/** the rounded tip: size of the last ring, and how far the point stands past the bone, both against the radius */
const CAP = { ring: 0.6, point: 0.45 } as const;
/** the palm between wrist and knuckles: share of the way, half width and half height in meters */
const PALM = [
  [0.15, 0.037, 0.022],
  [0.4, 0.043, 0.019],
  [0.63, 0.043, 0.017],
  [0.84, 0.04, 0.013],
] as const;
/** how much the two sides of the palm come forward of its middle, as a hand hollows, meters */
const CUP = 0.005;
/** how much lower the two pads of the heel reach, meters */
const PAD_DEPTH = 0.004;
/** the thumb grows out of the side of the palm between these two of its rings */
const THUMB_HOLE = [0, 2] as const;
/** how far the edge of that hole goes with the thumb, so that the ball moves along */
const BALL_SHARE = 0.35;

type Ring = number[];

/** one bone of a finger as it is shaped: where it runs from and to */
interface Link {
  bone: number;
  start: Vector3;
  end: Vector3;
}

/** whether the fingers of this hand are curled back under it */
export function hasFoldedFingers(segments: readonly Segment[], poses: readonly SegmentPose[], digit: number): boolean {
  const parent = segments[digit]!.parent;
  const way = (i: number) => poses[i]!.end.clone().sub(poses[i]!.start).normalize();
  return parent >= 0 && way(digit).dot(way(parent)) < FOLDED;
}

/** `wrist` is a loop of the arm, in its own order where `isOrdered`, else any order around the wrist */

export function createHandNet(
  segments: readonly Segment[],
  poses: readonly SegmentPose[],
  wrist: readonly BodyNetPoint[],
  side: 'Left',
  { isOrdered = false } = {},
): HandNet {
  const index = (name: string) => {
    const i = segments.findIndex((s) => s.id === `${name}${side}`);
    if (i < 0) throw new Error(`hand net: no segment ${name}${side}`);
    return i;
  };
  const points: BodyNetPoint[] = [...wrist];
  const triangles: HandNet['triangles'] = [];
  const add = (at: Vector3, w: BoneWeights) => points.push({ p: [at.x, at.y, at.z], w }) - 1;

  const hand = index('metacarpus');
  const knuckleBone = index('frontToes');
  const forward = poses[hand]!.end.clone().sub(poses[hand]!.start).normalize();
  const digit = (i: number) => index(`frontDigit${i + 1}`);
  const across = poses[digit(0)]!.start.clone().sub(poses[digit(FINGERS - 1)]!.start).projectOnPlane(forward).normalize();
  const up = new Vector3().crossVectors(across, forward);
  const offset = (center: Vector3, a: number, u: number) => center.clone().addScaledVector(across, a).addScaledVector(up, u);
  const radiusOf = (bone: number, end: 0 | 1) => segments[bone]!.definition.thickness[end];
  const asPosed = (bone: number): Link => ({ bone, start: poses[bone]!.start, end: poses[bone]!.end });

  /*
   * Folded fingers are shaped stretched out, along the hand bone, and then turned back onto their bones: the knuckle
   * bone is the first part of every finger then. `turns` is how far each bone is turned, toward the back of the hand.
   */
  const isFolded = hasFoldedFingers(segments, poses, digit(0));
  const hinge = new Vector3().crossVectors(forward, up).normalize();
  const angleOf = (i: number) => {
    const way = poses[i]!.end.clone().sub(poses[i]!.start);
    return Math.atan2(way.dot(up), way.dot(forward));
  };
  const turns = new Map<number, { angle: number; open: Vector3; lift: number }>();
  const fingers: Link[][] = Array.from({ length: FINGERS }, (_, i) => {
    if (!isFolded) return [`frontDigit`, `frontMiddle`, `frontTips`].map((name) => asPosed(index(`${name}${i + 1}`)));
    const length = (bone: number) => segments[bone]!.definition.length;
    const bones = [knuckleBone, digit(i), index(`frontTips${i + 1}`)];
    const spread = poses[digit(i)]!.start.clone().sub(poses[knuckleBone]!.end);
    let start = poses[hand]!.end.clone().addScaledVector(across, spread.dot(across));
    let angle = 0;
    return bones.map((bone, b) => {
      // it turns on from the bone before: the knuckle bone back over the hand, the fingers on through the palm side
      let turn = angleOf(bone) - angle;
      turn = wrapAngle(turn);
      if (b && turn > 0) turn -= Math.PI * 2;
      angle += turn;
      const radius = radiusOf(bones[1]!, 0);
      // the knuckle bone is one for all fingers: it is turned about the end of the hand, not about one finger's place
      turns.set(bone, { angle, open: b ? start : poses[hand]!.end, lift: radius * (b ? -FOLD_APART.under : FOLD_APART.over) });
      const link = { bone, start, end: start.clone().addScaledVector(forward, length(bone)) };
      start = link.end;
      return link;
    });
  });
  /** rings at a fold, set straight onto the folded bones: the front of the knuckle */
  const knuckleFronts: Ring[] = [];

  /** two loops running the same way round, `from` nearer the wrist */
  const stitch = (from: Ring, to: Ring) => {
    for (let k = 0; k < from.length; k++) {
      const next = (k + 1) % from.length;
      triangles.push([from[k]!, to[k]!, to[next]!], [from[k]!, to[next]!, from[next]!]);
    }
  };
  const zip = (from: Ring, to: Ring, axis: Vector3, a: Vector3, u: Vector3, keepsFrom = false) =>
    zipRings(points, triangles, from, to, axis, a, u, keepsFrom);

  // the knuckle ring: the four roots side by side, neighbours sharing a side point
  const roots = fingers.map((links) => links[0]!.start);
  const gaps = roots.slice(1).map((root, i) => root.clone().add(roots[i]!).multiplyScalar(0.5));
  const halves = roots.map((root, i) => root.distanceTo(roots[i + 1] ?? roots[i - 1]!) / 2);
  const shared: BoneWeights = isFolded ? [[hand, 0.5], [knuckleBone, 0.5]] : [[knuckleBone, 1]];
  // folded, the knuckle bone is the finger's first part and the hand itself ends here
  const under = isFolded ? hand : knuckleBone;
  const rootWeights = (i: number): BoneWeights => [[under, 0.5], [fingers[i]![0]!.bone, 0.5]];
  const sidePoints = [
    add(offset(roots[0]!, halves[0]!, 0), rootWeights(0)),
    ...gaps.map((gap) => add(gap, shared)),
    add(offset(roots[FINGERS - 1]!, -halves[FINGERS - 1]!, 0), rootWeights(FINGERS - 1)),
  ];
  const hexagons = roots.map((root, i) => {
    const radius = radiusOf(fingers[i]![0]!.bone, 0);
    const corner = (k: number) => add(offset(root, HEXAGON[k]![0] * halves[i]!, HEXAGON[k]![1] * radius), rootWeights(i));
    return [sidePoints[i]!, corner(1), corner(2), sidePoints[i + 1]!, corner(4), corner(5)];
  });
  const knuckles: Ring = [
    sidePoints[0]!,
    ...hexagons.flatMap((h) => [h[1]!, h[2]!, h[3]!]),
    ...[...hexagons].reverse().flatMap((h) => [h[4]!, h[5]!, h[0]!]).slice(0, -1),
  ];

  // the palm, ring by ring of the same make as the knuckle ring
  const wristCenter = poses[hand]!.start;
  const knuckleCenter = roots.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(FINGERS);
  const half = (knuckles.length - 2) / 2;
  const span = (roots[0]!.distanceTo(roots[FINGERS - 1]!) + halves[0]! + halves[FINGERS - 1]!) / 2;
  const scale = isFolded ? { width: span / PALM_OF.span, height: radiusOf(hand, 0) / PALM_OF.thickness } : { width: 1, height: 1 };
  const palm: Ring[] = PALM.map(([along, wide, high], r) => {
    const width = wide * scale.width;
    const height = high * scale.height;
    const center = wristCenter.clone().lerp(knuckleCenter, along);
    const weights: BoneWeights = r ? [[hand, 1]] : [[hand, 0.75], [index('forearm'), 0.25]];
    return knuckles.map((_, k) => {
      const isBack = k <= half + 1;
      // from the thumb side over to the little finger, then back below
      const a = isBack ? 1 - (2 * k) / (half + 1) : -1 + (2 * (k - half - 1)) / (half + 1);
      const round = Math.sqrt(Math.max(0, 1 - a ** 4));
      const pad = isBack || along > 0.7 ? 0 : PAD_DEPTH * Math.sin(Math.PI * Math.abs(a));
      const cup = isFolded ? 0 : CUP * a * a * Math.sin(Math.PI * along);
      return add(offset(center, a * width, (isBack ? 1 : -1) * (height * round + pad) - cup), weights);
    });
  });

  zip(wrist.map((_, i) => i), palm[0]!, forward, across, up, isOrdered);
  const loops = [...palm, knuckles];
  // the side of the palm between two of its rings is left open for the thumb
  const [first, last] = THUMB_HOLE;
  const count = knuckles.length;
  const isHole = (r: number, k: number) => r >= first && r < last && (k === 0 || k === count - 1);
  for (let r = 0; r + 1 < loops.length; r++) {
    for (let k = 0; k < count; k++) {
      if (isHole(r, k)) continue;
      const next = (k + 1) % count;
      triangles.push([loops[r]![k]!, loops[r + 1]![k]!, loops[r + 1]![next]!], [loops[r]![k]!, loops[r + 1]![next]!, loops[r]![next]!]);
    }
  }
  // the points inside the hole have no face left
  const unused = loops.slice(first + 1, last).map((ring) => ring[0]!);
  const rim: Ring = [
    ...loops.slice(first, last + 1).map((ring) => ring[1]!),
    loops[last]![0]!,
    ...loops.slice(first, last + 1).map((ring) => ring[count - 1]!).reverse(),
    loops[first]![0]!,
  ];

  /**
   * One finger from its first free ring to its tip. `swell` widens the first bone, as the ball of the thumb; returns
   * that first ring.
   */
  const addFinger = (links: readonly Link[], a: Vector3, u: Vector3, from: number, swell: number): { open: Ring; close: () => void } => {
    const rings: Ring[] = [];
    const addRing = (center: Vector3, radius: number, w: BoneWeights) => {
      rings.push(HEXAGON.map(([x, y]) => add(center.clone().addScaledVector(a, x * radius * SLIM.across).addScaledVector(u, y * radius * SLIM.up), w)));
    };
    links.forEach(({ bone, start, end }, b) => {
      const way = end.clone().sub(start).normalize();
      // folded, the knuckle bone is as thick as the fingers it is part of
      const radius = radiusOf(isFolded && bone === knuckleBone ? links[1]!.bone : bone, 0);
      if (b === 0) addRing(start.clone().lerp(end, from), radius * swell, from < 1 ? [[bone, 1]] : [[bone, 0.5], [links[1]!.bone, 0.5]]);
      // a finger that starts at its first joint has that ring already
      else if (b > 1 || from < 1) {
        const before = links[b - 1]!.bone;
        // at a fold each ring goes with one bone alone, or the two would cancel each other
        const isFold = isFolded && before === knuckleBone;
        addRing(start.clone().addScaledVector(way, -radius * JOINT), radius, isFold ? [[before, 1]] : [[before, 0.8], [bone, 0.2]]);
        if (isFold) {
          addRing(start, radius, [[bone, 1]]);
          knuckleFronts.push(rings.at(-1)!);
        }
        addRing(start.clone().addScaledVector(way, radius * JOINT), radius, isFold ? [[bone, 1]] : [[before, 0.2], [bone, 0.8]]);
      }
    });
    const tip = links.at(-1)!.bone;
    const { start, end } = links.at(-1)!;
    const way = end.clone().sub(start).normalize();
    const radius = radiusOf(tip, 1);
    addRing(end.clone().addScaledVector(way, -radius * CAP.ring), radius, [[tip, 1]]);
    addRing(end, radius * CAP.ring, [[tip, 1]]);
    const point = add(end.clone().addScaledVector(way, radius * CAP.point), [[tip, 1]]);
    return {
      open: rings[0]!,
      close: () => {
        for (let r = 0; r + 1 < rings.length; r++) stitch(rings[r]!, rings[r + 1]!);
        const end6 = rings.at(-1)!;
        end6.forEach((corner, k) => triangles.push([corner, point, end6[(k + 1) % end6.length]!]));
      },
    };
  };

  fingers.forEach((links, i) => {
    const finger = addFinger(links, across, up, 0.3, 1);
    stitch(hexagons[i]!, finger.open);
    finger.close();
  });

  // an ape's thumb has two bones, a human's three
  const thumb = ['thumb', 'thumbMiddle', 'thumbTip'].filter((name) => segments.some((s) => s.id === `${name}${side}`)).map((name) => asPosed(index(name)));
  const way = thumb[1]!.end.clone().sub(thumb[0]!.start).normalize();
  const a = new Vector3().crossVectors(way, up).normalize();
  const u = new Vector3().crossVectors(a, way);
  for (const i of rim) points[i] = { ...points[i]!, w: [...points[i]!.w.map(([bone, share]) => [bone, share * (1 - BALL_SHARE)] as const), [thumb[0]!.bone, BALL_SHARE]] };
  const finger = addFinger(thumb, a, u, 1, 1.3);
  // both loops are read as seen from the side of the palm, the plane the hole lies in
  zip(rim, finger.open, across, forward.clone().negate(), up);
  finger.close();

  if (isFolded) {
    // each point from where it lies on the stretched hand to where its bones carry it
    const turned = new Set(knuckleFronts.flat());
    const local = new Vector3();
    for (const [i, { p, w }] of points.entries()) {
      if (i < wrist.length || turned.has(i) || !w.some(([bone]) => turns.has(bone))) continue;
      const at = new Vector3();
      for (const [bone, share] of w) {
        const turn = turns.get(bone);
        if (!turn) {
          at.addScaledVector(local.set(...p), share);
          continue;
        }
        const rotation = new Quaternion().setFromAxisAngle(hinge, turn.angle);
        // across the hand a finger keeps its place; the knuckle bone starts at the end of the hand
        local.set(...p).sub(turn.open);
        const aside = across.clone().multiplyScalar(local.dot(across));
        local.sub(aside).applyQuaternion(rotation).add(aside).add(poses[bone]!.start);
        const apart = up.clone().applyQuaternion(new Quaternion().setFromAxisAngle(hinge, turns.get(knuckleBone)!.angle));
        at.addScaledVector(local.addScaledVector(apart, turn.lift), share);
      }
      points[i] = { p: [at.x, at.y, at.z], w };
    }
    for (const ring of knuckleFronts) {
      const ahead = poses[knuckleBone]!.end.clone().sub(poses[knuckleBone]!.start).normalize();
      const center = ring.reduce((sum, i) => sum.add(local.set(...points[i]!.p)), new Vector3()).divideScalar(ring.length);
      // the joint the finger has folded, moved from the stretched hand to the folded one
      const spread = center.clone().sub(poses[hand]!.end).dot(across);
      const joint = poses[knuckleBone]!.end.clone().addScaledVector(across, spread);
      for (const i of ring) {
        const offset = local.set(...points[i]!.p).clone().sub(center);
        const at = joint
          .clone()
          .addScaledVector(across, offset.dot(across))
          .addScaledVector(ahead, offset.dot(up) + radiusOf(digit(0), 0) * FOLD_APART.front);
        points[i] = { p: [at.x, at.y, at.z], w: points[i]!.w };
      }
    }
  }

  // drop the points without a face and close up the numbering
  const moved = new Map<number, number>();
  const kept = points.filter((_, i) => !unused.includes(i) && (moved.set(i, moved.size), true));
  return { points: kept, triangles: triangles.map(([x, y, z]) => [moved.get(x)!, moved.get(y)!, moved.get(z)!]) };
}

/** two loops of different length, walked side by side by their angle around the way between them */
export function zipRings(
  points: readonly BodyNetPoint[],
  triangles: HandNet['triangles'],
  from: readonly number[],
  to: readonly number[],
  axis: Vector3,
  a: Vector3,
  u: Vector3,
  keepsFrom = false,
): void {
  const sorted = (ring: readonly number[], keeps = false) => {
    const at = ring.map((i) => new Vector3(...points[i]!.p));
    const center = at.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(at.length);
    const angles = at
      .map((p, k) => {
        const way = p.sub(center).projectOnPlane(axis);
        return [ring[k]!, (Math.atan2(way.dot(u), way.dot(a)) + Math.PI * 2) % (Math.PI * 2)] as const;
      });
    if (!keeps) return angles.sort((x, y) => x[1] - y[1]);
    // a loop of the arm keeps its order, or edges would cross: it only starts at its first angle
    const first = angles.reduce((low, entry, k) => (entry[1] < angles[low]![1] ? k : low), 0);
    let last = 0;
    return [...angles.slice(first), ...angles.slice(0, first)].map(([i, angle]) => {
      if (angle > last && angle - last < Math.PI) last = angle;
      return [i, last] as const;
    });
  };
  const [p, q] = [sorted(from, keepsFrom), sorted(to)];
  const angle = (ring: typeof p, k: number) => ring[k % ring.length]![1] + Math.floor(k / ring.length) * Math.PI * 2;
  let i = 0;
  let j = 0;
  while (i < p.length || j < q.length) {
    const isFrom = j >= q.length || (i < p.length && angle(p, i + 1) <= angle(q, j + 1));
    const [a0, b0] = [p[i % p.length]![0], q[j % q.length]![0]];
    if (isFrom) triangles.push([a0, b0, p[++i % p.length]![0]]);
    else triangles.push([a0, b0, q[++j % q.length]![0]]);
  }
}
