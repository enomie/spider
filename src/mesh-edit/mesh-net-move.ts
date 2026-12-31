import { MathUtils } from 'three';
// src/mesh-edit/mesh-net-move.ts
// Moving points of a net. Locked points stay fixed; in a mirrored net points on x = 0 stay on it and the others do
// not cross it. The soft move drags neighbors along, measured over the edges, so nearby but unconnected surfaces
// stay put.
import { MESH_MIN_SIDE_X_M, type MeshNet, type MeshNetRules, type MeshPosition, type MeshTriangle } from './mesh-net.ts';

/** Share of the move (0..1] for every point within `radiusM` of `start` along the edges. */
function moveShares<P>(
  net: MeshNet<P, MeshTriangle>,
  rules: MeshNetRules<P>,
  start: number,
  radiusM: number
): Map<number, number> {
  const neighbors = new Map<number, Set<number>>();
  for (const [a, b, c] of net.triangles) {
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      neighbors.set(from, (neighbors.get(from) ?? new Set()).add(to));
      neighbors.set(to, (neighbors.get(to) ?? new Set()).add(from));
    }
  }
  // shortest paths from `start`; parts are small, so the open set is searched linearly
  const distances = new Map([[start, 0]]);
  const open = new Set([start]);
  while (open.size > 0) {
    let current = start;
    let best = Infinity;
    for (const index of open) {
      const distance = distances.get(index) ?? Infinity;
      if (distance < best) {
        best = distance;
        current = index;
      }
    }
    open.delete(current);
    const from = net.points[current];
    if (rules.isLocked(from)) {
      continue;
    }
    for (const index of neighbors.get(current) ?? []) {
      const to = net.points[index];
      if (rules.isLocked(to)) {
        continue;
      }
      const [fx, fy, fz] = rules.positionOf(from);
      const [tx, ty, tz] = rules.positionOf(to);
      const distance = best + Math.hypot(tx - fx, ty - fy, tz - fz);
      if (distance < radiusM && distance < (distances.get(index) ?? Infinity)) {
        distances.set(index, distance);
        open.add(index);
      }
    }
  }
  return new Map(
    [...distances].map(([index, distance]) => {
      const near = distance === 0 ? 1 : 1 - distance / radiusM;
      return [index, MathUtils.smoothstep(near, 0, 1)];
    })
  );
}

/** The net's points after moving point `index` to `target`; `softRadiusM` 0 moves only that point. */
export function moveMeshPoint<P>(
  net: MeshNet<P, MeshTriangle>,
  rules: MeshNetRules<P>,
  index: number,
  target: MeshPosition,
  softRadiusM: number
): readonly P[] {
  const moved = net.points[index];
  if (rules.isLocked(moved)) {
    return net.points;
  }
  const from = rules.positionOf(moved);
  const onCentre = (x: number): boolean => rules.mirrored && x === 0;
  const sideX = (x: number): number => (rules.mirrored ? Math.max(x, MESH_MIN_SIDE_X_M) : x);
  // a centre point cannot leave x = 0, so its neighbors must not get a sideways move from it either
  const delta = [onCentre(from[0]) ? 0 : sideX(target[0]) - from[0], target[1] - from[1], target[2] - from[2]];
  const shares = softRadiusM > 0 ? moveShares(net, rules, index, softRadiusM) : new Map([[index, 1]]);
  return net.points.map((point, i) => {
    const share = shares.get(i);
    if (share === undefined || rules.isLocked(point)) {
      return point;
    }
    const [x, y, z] = rules.positionOf(point);
    return rules.movedPoint(point, [
      onCentre(x) ? 0 : sideX(x + delta[0] * share),
      y + delta[1] * share,
      z + delta[2] * share
    ]);
  });
}
