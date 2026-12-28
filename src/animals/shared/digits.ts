/**
 * A toe, finger or thumb as two bones, base and tip. A paw lists the digits it has: one block and a thumb for a mitten
 * like the tiger's, five of its own for an ape.
 */
import type { SegmentDefinition } from './skeleton-definition';

export interface Digit {
  name: string;
  tipName: string;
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

export function createDigit({ name, tipName, parent, at, offset, direction, splay = 0, length, thickness, mass }: Digit): SegmentDefinition[] {
  const shared = { part: 'leg', isMirrored: true, direction, splay, isSeverable: true } as const;
  const joint = { kind: 'hinge', bend: [-70, 70] } as const;
  return [
    { ...shared, name, parent, at, offset, length: length[0], thickness: [thickness[0], thickness[1]], mass: mass / 2, joint },
    { ...shared, name: tipName, parent: name, at: 1, offset: [0, 0, 0], length: length[1], thickness: [thickness[1], thickness[2]], mass: mass / 2, joint },
  ];
}
