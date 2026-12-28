/** The colors the triangles of a body net can take. */
export const BODY_PALETTE = {
  orange: 0xd9822b,
  rust: 0xa9561f,
  black: 0x1d1712,
  white: 0xf2ede3,
  cream: 0xe6cfa6,
  brown: 0x6b4a33,
  gray: 0x77716a,
  pink: 0xc9837c,
} as const;

export type BodyColor = keyof typeof BODY_PALETTE;

export const BODY_COLORS = Object.keys(BODY_PALETTE) as BodyColor[];
