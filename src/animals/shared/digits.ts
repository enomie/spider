/**
 * A toe, finger or thumb as two bones, base and tip, or three with a middle one. A paw lists the digits it has: one block and a thumb for a mitten
 * like the tiger's, five of its own for an ape.
 */
import type { SegmentDefinition } from './skeleton-definition';

export interface Digit {
  name: string;
  tipName: string;
  /** the bone between base and tip, if it has three */
  middle?: { name: string; length: number };
  parent: string;
  /** share of the parent's length, and from there left, up, forward */
  at: number;
  offset: readonly [number, number, number];
  direction: number;
  splay?: number;
  length: readonly [base: number, tip: number];
  /** radius at the root, the middle joint and the end */
  thickness: readonly [number, number, number];
  mass: number;
}

export function createDigit({ name, tipName, middle, parent, at, offset, direction, splay = 0, length, thickness, mass }: Digit): SegmentDefinition[] {
  const shared = { part: 'leg', isMirrored: true, direction, splay, isSeverable: true } as const;
  const joint = { kind: 'hinge', bend: [-70, 70] } as const;
  const [root, knuckle, end] = thickness;
  const share = mass / (middle ? 3 : 2);
  const next = { ...shared, at: 1, offset: [0, 0, 0], mass: share, joint } as const;
  const last = middle ? (knuckle + end) / 2 : knuckle;
  return [
    { ...shared, name, parent, at, offset, length: length[0], thickness: [root, knuckle], mass: share, joint },
    ...(middle ? [{ ...next, name: middle.name, parent: name, length: middle.length, thickness: [knuckle, last] as const }] : []),
    { ...next, name: tipName, parent: middle?.name ?? name, length: length[1], thickness: [last, end] },
  ];
}
