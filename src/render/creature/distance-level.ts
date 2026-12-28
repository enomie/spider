/** shells drawn up to each camera distance, meters; beyond the last one only the velvet below remains */
const LEVELS = [
  { within: 6, shells: 24 },
  { within: 12, shells: 12 },
  { within: 22, shells: 6 },
] as const;

export const MAX_SHELLS = LEVELS[0].shells;

/** How many fur shells to draw for a camera this far away. */
export const shellsAt = (distance: number): number => LEVELS.find(({ within }) => distance <= within)?.shells ?? 0;

/** fewer shells than this show as separate sheets */
const MIN_SHELLS = 8;

/** Shells of one part: `share` is its hair length against the longest, so short hair keeps the spacing of long hair. */
export const shellsFor = (count: number, share: number): number =>
  Math.min(count, Math.max(MIN_SHELLS, Math.ceil(count * share)));
