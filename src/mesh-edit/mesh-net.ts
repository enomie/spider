// src/mesh-edit/mesh-net.ts
// A triangle net the mesh tools can edit, and the rules of one kind of net.

export type MeshPosition = readonly [number, number, number];

/** Three point indices, counter-clockwise seen from outside, then whatever the format stores per triangle. */
export type MeshTriangle = readonly [number, number, number, ...unknown[]];

export type MeshNet<P, T extends MeshTriangle> = { readonly points: readonly P[]; readonly triangles: readonly T[] };

export type MeshNetRules<P> = {
  /** Only the half `x >= 0` is stored and the rest is its mirror image; points on `x = 0` are shared. */
  readonly mirrored: boolean;
  positionOf: (point: P) => MeshPosition;
  /** Locked points are never moved or deleted, and edges between two of them are never split or made. */
  isLocked: (point: P) => boolean;
  movedPoint: (point: P, position: MeshPosition) => P;
  /** A new point at `position`, taking over the data of `sources` (point, share). */
  mixedPoint: (position: MeshPosition, sources: readonly (readonly [P, number])[], onCentre: boolean) => P;
};

/** Closest a point beside the centre line may come to it; exactly 0 would make it a centre point. */
export const MESH_MIN_SIDE_X_M = 0.001;
