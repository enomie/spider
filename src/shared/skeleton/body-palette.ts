/** The colors the triangles of a body net can take: fixed ones, and those that belong to the figure. */
export const BODY_PALETTE = {
  orange: 0xd9822b,
  slate: 0x6d8494,
  rust: 0xa9561f,
  black: 0x1d1712,
  white: 0xf2ede3,
  cream: 0xe6cfa6,
  brown: 0x6b4a33,
  gray: 0x77716a,
  lightGray: 0xb3ada4,
  pink: 0xc9837c,
  olive: 0x556b2f,
  navy: 0x000080,
  charcoal: 0x333333,
} as const;

/** the shades each color of the figure is chosen from, the first one unless chosen otherwise */
export const FIGURE_SHADES = {
  skin: [0xfbceb1, 0xe8b08a, 0xc68662, 0x9a6244, 0x6a422d],
  hair: [0x635147, 0x1f1713, 0x8a5a2b, 0xd9b36c, 0xa8a29c],
  eyes: [0x1f6f8b, 0x4a7a3f, 0x6b4a2b, 0x2e2018, 0x8093a3],
  lips: [0x954535, 0xc4706a, 0xa33a3f, 0xb8806a, 0x6e3a34],
} as const;

export type FigureColor = keyof typeof FIGURE_SHADES;
export type BodyColor = keyof typeof BODY_PALETTE | keyof typeof GLOW_COLORS | FigureColor;
/** the figure's own colors as hex values */
export type FigureColors = Readonly<Record<FigureColor, number>>;

/** colors that shine by themselves, with how strongly */
export const GLOW_COLORS = {
  /** its color while the wearer is well off; it changes with their status */
  statusLight: { color: 0x3ddc62, strength: 1 },
  screen: { color: 0x4fb8e8, strength: 0.6 },
} as const;

/** what a status light shows; the game chooses, from the fuel of the jetpack for instance */
export const STATUS_LOOKS = {
  full: { color: GLOW_COLORS.statusLight.color, isBlinking: false },
  low: { color: 0xff9a1f, isBlinking: false },
  sputter: { color: 0xff2a1f, isBlinking: true },
} as const;

export type StatusState = keyof typeof STATUS_LOOKS;
export const STATUS_STATES = Object.keys(STATUS_LOOKS) as StatusState[];
type GlowColor = keyof typeof GLOW_COLORS;

export const FIGURE_COLOR_NAMES = Object.keys(FIGURE_SHADES) as FigureColor[];
export const BODY_COLORS = [...FIGURE_COLOR_NAMES, ...(Object.keys(BODY_PALETTE) as (keyof typeof BODY_PALETTE)[]), ...(Object.keys(GLOW_COLORS) as GlowColor[])] as BodyColor[];

export const DEFAULT_FIGURE_COLORS: FigureColors = {
  skin: FIGURE_SHADES.skin[0],
  hair: FIGURE_SHADES.hair[0],
  eyes: FIGURE_SHADES.eyes[0],
  lips: FIGURE_SHADES.lips[0],
};

export const isFigureColor = (color: BodyColor): color is FigureColor => color in FIGURE_SHADES;

const isGlowColor = (color: BodyColor): color is GlowColor => color in GLOW_COLORS;

export const hexOf = (color: BodyColor, figure: FigureColors): number =>
  isFigureColor(color) ? figure[color] : isGlowColor(color) ? GLOW_COLORS[color].color : BODY_PALETTE[color];

export const glowOf = (color: BodyColor): number => (isGlowColor(color) ? GLOW_COLORS[color].strength : 0);
