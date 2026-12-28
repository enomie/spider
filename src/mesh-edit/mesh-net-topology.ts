// src/mesh-edit/mesh-net-topology.ts
// Changing a net: new points on triangles and edges, flipping an edge, deleting a point. Every change keeps the
// surface closed (a mirrored one together with its mirror half) and the locked points as they are; `null` means the
// change is not possible there.
import * as THREE from 'three/webgpu';
import { MESH_MIN_SIDE_X_M, type MeshNet, type MeshNetRules, type MeshTriangle } from './mesh-net.ts';

/** A click with a smaller barycentric share than this splits the edge next to it. */
const EDGE_SNAP_SHARE = 0.12;

const hasEdge = (triangle: MeshTriangle, a: number, b: number): boolean =>
  triangle.slice(0, 3).includes(a) && triangle.slice(0, 3).includes(b);
/** The corners of `triangle` in the same winding, starting at point `first`. */
function startingAt([a, b, c]: MeshTriangle, first: number): [number, number, number] {
  if (first === a) {
    return [a, b, c];
  }
  return first === b ? [b, c, a] : [c, a, b];
}
/** `triangle` with other corners and its own data. */
const withCorners = <T extends MeshTriangle>(triangle: T, a: number, b: number, c: number): T =>
  [a, b, c, ...triangle.slice(3)] as unknown as T;

/** What the changes ask about a net's points. */
function readNet<P>(net: MeshNet<P, MeshTriangle>, rules: MeshNetRules<P>) {
  return {
    positionOf: (index: number): THREE.Vector3 => new THREE.Vector3(...rules.positionOf(net.points[index])),
    isLocked: (index: number): boolean => rules.isLocked(net.points[index]),
    isCentre: (index: number): boolean => rules.mirrored && rules.positionOf(net.points[index])[0] === 0
  };
}

/** `onEdge`: the point split an edge, not just one triangle. */
export type AddedMeshPoint<N> = { net: N; index: number; onEdge: boolean };

/** Splits every triangle on the edge `a`-`b` at share `t` from `a`. Edges between locked points stay. */
function splitEdge<P, T extends MeshTriangle, N extends MeshNet<P, T>>(
  net: N,
  rules: MeshNetRules<P>,
  a: number,
  b: number,
  t: number
): AddedMeshPoint<N> | null {
  const { positionOf, isLocked, isCentre } = readNet(net, rules);
  if (isLocked(a) && isLocked(b)) {
    return null;
  }
  const onCentre = isCentre(a) && isCentre(b);
  const position = positionOf(a).lerp(positionOf(b), t);
  const index = net.points.length;
  const point = rules.mixedPoint(
    [onCentre ? 0 : sideX(rules, position.x), position.y, position.z],
    [[net.points[a], 1 - t], [net.points[b], t]],
    onCentre
  );
  const added: T[] = [];
  const triangles = net.triangles.map((triangle): T => {
    if (!hasEdge(triangle, a, b)) {
      return triangle;
    }
    const third = triangle.slice(0, 3).find((corner) => corner !== a && corner !== b) as number;
    const [, next, last] = startingAt(triangle, third);
    added.push(withCorners(triangle, third, index, last));
    return withCorners(triangle, third, next, index);
  });
  return { index, onEdge: true, net: { ...net, points: [...net.points, point], triangles: [...triangles, ...added] } };
}

const sideX = (rules: { mirrored: boolean }, x: number): number =>
  rules.mirrored ? Math.max(x, MESH_MIN_SIDE_X_M) : x;

/** A new point at `hit`, a position on triangle `triangle` or on its mirror image: near an edge the edge is split,
 * else the triangle becomes three. */
export function addMeshPoint<P, T extends MeshTriangle, N extends MeshNet<P, T>>(
  net: N,
  rules: MeshNetRules<P>,
  triangle: number,
  hit: THREE.Vector3
): AddedMeshPoint<N> | null {
  const split = net.triangles.at(triangle);
  if (split === undefined) {
    return null;
  }
  const { positionOf } = readNet(net, rules);
  const [a, b, c] = split;
  const [pa, pb, pc] = [a, b, c].map(positionOf);
  const onHalf = new THREE.Vector3(rules.mirrored ? Math.abs(hit.x) : hit.x, hit.y, hit.z);
  const shares = new THREE.Triangle(pa, pb, pc).getBarycoord(onHalf, new THREE.Vector3());
  if (shares === null) {
    return null;
  }
  const mix = shares.toArray();
  const lowest = mix.indexOf(Math.min(...mix));
  if (mix[lowest] < EDGE_SNAP_SHARE) {
    const from = (lowest + 1) % 3;
    const to = (lowest + 2) % 3;
    const onEdge = splitEdge<P, T, N>(
      net,
      rules,
      [a, b, c][from],
      [a, b, c][to],
      mix[to] / (mix[from] + mix[to])
    );
    if (onEdge !== null) {
      return onEdge;
    }
  }
  const position = new THREE.Vector3()
    .addScaledVector(pa, mix[0])
    .addScaledVector(pb, mix[1])
    .addScaledVector(pc, mix[2]);
  const index = net.points.length;
  const point = rules.mixedPoint(
    [sideX(rules, position.x), position.y, position.z],
    [[net.points[a], mix[0]], [net.points[b], mix[1]], [net.points[c], mix[2]]],
    false
  );
  return {
    index,
    onEdge: false,
    net: {
      ...net,
      points: [...net.points, point],
      // the first of the three keeps the place of the split triangle
      triangles: [
        ...net.triangles.map((existing, i) => (i === triangle ? withCorners(existing, a, b, index) : existing)),
        withCorners(split, b, c, index),
        withCorners(split, c, a, index)
      ]
    }
  };
}

/** Turns the edge two triangles share into the edge between their other two corners. */
export function flipMeshEdge<P, T extends MeshTriangle, N extends MeshNet<P, T>>(
  net: N,
  rules: MeshNetRules<P>,
  first: number,
  second: number
): N | null {
  const { isLocked, isCentre } = readNet(net, rules);
  const one = net.triangles.at(first);
  const two = net.triangles.at(second);
  if (one === undefined || two === undefined || first === second) {
    return null;
  }
  const corners = two.slice(0, 3);
  const a = one.slice(0, 3).find((corner) => !corners.includes(corner)) as number;
  if (one.slice(0, 3).filter((corner) => corners.includes(corner)).length !== 2) {
    return null;
  }
  const [, u, v] = startingAt(one, a);
  const b = corners.find((corner) => corner !== u && corner !== v) as number;
  // the new edge must not exist yet, and must neither lie on the centre line nor join two locked points
  if (
    net.triangles.some((triangle) => hasEdge(triangle, a, b)) ||
    (isCentre(a) && isCentre(b)) ||
    (isLocked(a) && isLocked(b))
  ) {
    return null;
  }
  return {
    ...net,
    triangles: net.triangles.map((triangle, i) => {
      if (i === first) {
        return withCorners(one, a, u, b);
      }
      return i === second ? withCorners(two, b, v, a) : triangle;
    })
  };
}

const edgesOf = (triangles: readonly MeshTriangle[]): [number, number][] =>
  triangles.flatMap(([a, b, c]): [number, number][] => [[a, b], [b, c], [c, a]]);

/**
 * Whether `filling` closes the loop cleanly: it runs along every loop edge once, its inner edges pair up, none of
 * them doubles an edge of the other triangles or lies on the centre line.
 */
function closesHole(
  isCentre: (index: number) => boolean,
  kept: readonly MeshTriangle[],
  filling: readonly MeshTriangle[],
  loop: readonly number[]
): boolean {
  const key = (from: number, to: number): string => `${String(from)}>${String(to)}`;
  const taken = new Set(edgesOf(kept).map(([from, to]) => key(from, to)));
  const own = new Set(edgesOf(filling).map(([from, to]) => key(from, to)));
  const along = new Set(loop.map((from, i) => key(from, loop[(i + 1) % loop.length])));
  if (new Set(loop).size !== loop.length || own.size !== filling.length * 3 || [...along].some((edge) => !own.has(edge))) {
    return false;
  }
  return edgesOf(filling).every(([from, to]) => {
    if (taken.has(key(from, to))) {
      return false;
    }
    if (along.has(key(from, to))) {
      return true;
    }
    return own.has(key(to, from)) && !taken.has(key(to, from)) && !(isCentre(from) && isCentre(to));
  });
}

/** Removes a point and closes the hole with triangles between its neighbors. */
export function deleteMeshPoint<P, T extends MeshTriangle, N extends MeshNet<P, T>>(
  net: N,
  rules: MeshNetRules<P>,
  index: number
): N | null {
  const { positionOf, isLocked, isCentre } = readNet(net, rules);
  if (isLocked(index)) {
    return null;
  }
  const around = net.triangles.filter((triangle) => triangle.slice(0, 3).includes(index));
  // the far edges of the surrounding triangles, as "from -> to"
  const next = new Map(around.map((triangle) => startingAt(triangle, index).slice(1) as [number, number]));
  const targets = new Set(next.values());
  const open = [...next.keys()].filter((from) => !targets.has(from));
  const start = open.at(0) ?? next.keys().next().value;
  if (start === undefined || next.size !== around.length || open.length > 1) {
    return null;
  }
  const loop = [start];
  for (let corner = next.get(start); corner !== undefined && corner !== start; corner = next.get(corner)) {
    loop.push(corner);
  }
  // an open fan is only allowed along the centre line, where the mirror half closes it
  const closesOnCentre = isCentre(index) && isCentre(loop[0]) && isCentre(loop[loop.length - 1]);
  if (loop.length < 3 || loop.length !== next.size + open.length || (open.length === 1 && !closesOnCentre)) {
    return null;
  }

  // flatten the hole across its mean normal and cut it into triangles
  const normal = new THREE.Vector3();
  for (const [a, b, c] of around) {
    normal.add(new THREE.Triangle(...[a, b, c].map(positionOf)).getNormal(new THREE.Vector3()));
  }
  const flatten = new THREE.Quaternion().setFromUnitVectors(normal.normalize(), new THREE.Vector3(0, 0, 1));
  const flat = loop.map((corner) => {
    const point = positionOf(corner).applyQuaternion(flatten);
    return new THREE.Vector2(point.x, point.y);
  });
  const cut = THREE.ShapeUtils.triangulateShape([...flat], []);
  if (cut.length !== loop.length - 2) {
    return null;
  }
  // the new triangles take the data most of the removed ones had
  const dataOf = (triangle: MeshTriangle): string => JSON.stringify(triangle.slice(3));
  const countOf = (triangle: MeshTriangle): number => around.filter((other) => dataOf(other) === dataOf(triangle)).length;
  const model = [...around].sort((a, b) => countOf(b) - countOf(a))[0];
  // the cut triangles all wind the same way; turn them if that is not the winding of the loop
  const loopTurnsLeft = THREE.ShapeUtils.area(flat) > 0;
  const filling = cut.map(([i, j, k]) => {
    const turnsLeft = THREE.ShapeUtils.area([flat[i], flat[j], flat[k]]) > 0;
    return turnsLeft === loopTurnsLeft
      ? withCorners(model, loop[i], loop[j], loop[k])
      : withCorners(model, loop[i], loop[k], loop[j]);
  });

  const kept = net.triangles.filter((triangle) => !triangle.slice(0, 3).includes(index));
  if (!closesHole(isCentre, kept, filling, loop)) {
    return null;
  }
  const shifted = (corner: number): number => (corner > index ? corner - 1 : corner);
  return {
    ...net,
    points: net.points.filter((_, i) => i !== index),
    triangles: [...kept, ...filling].map((triangle) => {
      const [a, b, c] = triangle;
      return withCorners(triangle, shifted(a), shifted(b), shifted(c));
    })
  };
}
