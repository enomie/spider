import type { SegmentDefinition } from './skeleton-definition';

/** what differs from link to link; the rest follows from the place in the chain */
type ChainLink = Pick<SegmentDefinition, 'direction' | 'length' | 'thickness' | 'mass' | 'joint'> &
  Partial<Pick<SegmentDefinition, 'at' | 'offset'>>;

/** A neck or a tail: severable segments in a row, numbered from the one that hangs on `root`. */
export const createSegmentChain = (
  part: 'neck' | 'tail',
  count: number,
  root: string,
  describe: (index: number) => ChainLink,
): SegmentDefinition[] =>
  Array.from({ length: count }, (_, i) => ({
    name: `${part}${i + 1}`,
    parent: i ? `${part}${i}` : root,
    part,
    at: 1,
    offset: [0, 0, 0],
    isSeverable: true,
    ...describe(i),
  }));
