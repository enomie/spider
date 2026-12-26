/** shells drawn up to each camera distance, meters; beyond the last one only the velvet below remains */
const LEVELS = [
  { within: 6, shells: 24 },
  { within: 12, shells: 12 },
  { within: 22, shells: 6 },
] as const;

export const MAX_SHELLS = LEVELS[0].shells;

/** How many fur shells to draw for a camera this far away. */
export const shellsAt = (distance: number): number => LEVELS.find(({ within }) => distance <= within)?.shells ?? 0;
