export const LEAF_ARRANGEMENTS = ['alternate', 'opposite', 'spiral'] as const;
export type LeafArrangement = (typeof LEAF_ARRANGEMENTS)[number];

/** what the panel offers; the ranges are in `SETTING_RANGES` */
export const LEAF_SHAPES = ['lanceolate', 'ovate', 'heart', 'grass', 'needles', 'frond'] as const;
export type LeafShape = (typeof LEAF_SHAPES)[number];

export const BLOSSOM_SHAPES = ['star', 'daisy', 'umbel', 'catkin'] as const;
export type BlossomShape = (typeof BLOSSOM_SHAPES)[number];

export const FRUIT_SHAPES = ['berries', 'round', 'cone', 'orb', 'squat', 'spike', 'pods'] as const;
export type FruitShape = (typeof FRUIT_SHAPES)[number];

/** how long the branches of the stem are by height; `free` leaves it to what the stem has left */
export const CROWN_SHAPES = ['free', 'cone', 'round', 'umbrella'] as const;
export type CrownShape = (typeof CROWN_SHAPES)[number];

export interface PlantSettings {
  height: number;
  branching: number;
  gnarl: number;
  /** -1 hanging, 0 spreading, 1 upright */
  growthDirection: number;
  /** between a branch and its parent, in degrees */
  branchAngle: number;
  thickness: number;
  /** ball radius relative to the stem radius; gnarl adds to it */
  ballSize: number;
  arrangement: LeafArrangement;
  /** how far the stem has turned to wood, from the thick parts toward the tips */
  lignification: number;
  /** share of the stem that stays without branches */
  crownStart: number;
  crownShape: CrownShape;
  /** leaves at each leaf place of a twig */
  leafCluster: number;
  leafShape: LeafShape;
  /** blade length as a factor of the preset's */
  leafSize: number;
  /** zero means no leaves */
  leafDensity: number;
  leafDroop: number;
  blossomShape: BlossomShape;
  /** `#rrggbb` */
  blossomColor: string;
  /** zero means none */
  blossomDensity: number;
  /** as a factor of the preset's */
  blossomSize: number;
  fruitShape: FruitShape;
  fruitColor: string;
  fruitDensity: number;
  fruitSize: number;
}

export type BarkKind = 'brown' | 'birch' | 'pine' | 'sand' | 'umber';

/** fixed traits of a preset */
export interface PlantShape {
  minSegments: number;
  maxSegments: number;
  segmentLength: number;
  /** share of the parent's remaining segments a branch gets; below one keeps the leading tip ahead */
  branchLength: number;
  maxOrder: number;
  leafLength: number;
  /** length of a blossom and of a fruit; none grow if left out */
  blossomLength?: number;
  fruitLength?: number;
  /** fruits only at the ends of the shoots, instead of along the twigs too */
  isFruitAtTips?: boolean;
  /** leaves only grow where the stem is at most this many tip radii thick */
  leafReach: number;
  /** from this order on, shoots follow the growth direction; lower ones rise */
  directedOrder: number;
  /** fewest segments of a branch of that order or higher */
  directedSegments: number;
  /** buds at the root, for shoots that start at the ground */
  basalBuds: 0 | 1 | 2;
  tipRadius: number;
  /** how much thicker the stem is at its foot than the branches would make it; one if left out */
  stemGirth?: number;
  /** 0..1, how far limbs stray from the even pattern in direction, length, angle and by gaps; none if left out */
  irregularity?: number;
  /** leaves spring from the ground: they may be far longer than the stem is high */
  isRosette?: boolean;
  /** brown if left out */
  bark?: BarkKind;
}

export interface PlantDefinition {
  settings: PlantSettings;
  shape: PlantShape;
}

export type NumericSetting = Exclude<keyof PlantSettings, 
  'arrangement' | 'leafShape' | 'crownShape' | 'blossomShape' | 'blossomColor' | 'fruitShape' | 'fruitColor'>;

export const SETTING_RANGES: Record<NumericSetting, { min: number; max: number; step: number }> = {
  height: { min: 0, max: 1, step: 0.01 },
  branching: { min: 0, max: 1, step: 0.01 },
  gnarl: { min: 0, max: 1, step: 0.01 },
  growthDirection: { min: -1, max: 1, step: 0.02 },
  branchAngle: { min: 10, max: 100, step: 1 },
  thickness: { min: 0.4, max: 2.5, step: 0.05 },
  ballSize: { min: 0.9, max: 1.8, step: 0.01 },
  crownStart: { min: 0, max: 0.7, step: 0.01 },
  leafCluster: { min: 1, max: 8, step: 1 },
  lignification: { min: 0, max: 1, step: 0.01 },
  leafSize: { min: 0.3, max: 2.5, step: 0.05 },
  leafDensity: { min: 0, max: 1, step: 0.01 },
  leafDroop: { min: 0, max: 1, step: 0.01 },
  blossomDensity: { min: 0, max: 1, step: 0.01 },
  blossomSize: { min: 0.3, max: 2.5, step: 0.05 },
  fruitDensity: { min: 0, max: 1, step: 0.01 },
  fruitSize: { min: 0.3, max: 2.5, step: 0.05 },
};
