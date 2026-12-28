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
  // the figure's own colors and those of its clothes, after the Apokalypto character parts
  skin: 0xfbceb1,
  hair: 0x635147,
  eyes: 0x1f6f8b,
  lips: 0x954535,
  olive: 0x556b2f,
  navy: 0x000080,
  charcoal: 0x333333,
} as const;

export type BodyColor = keyof typeof BODY_PALETTE;

export const BODY_COLORS = Object.keys(BODY_PALETTE) as BodyColor[];
