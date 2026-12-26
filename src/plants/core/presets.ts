import type { PlantDefinition } from './plant-definition';

export const PRESET_NAMES = ['herb', 'shrub', 'bamboo', 'sapling', 'broadleaf', 'spruce', 'willow'] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

export const PLANT_PRESETS: Record<PresetName, PlantDefinition> = {
  herb: {
    settings: { height: 0.4, branching: 0.45, gnarl: 0.15, growthDirection: 0.55, branchAngle: 45, thickness: 1, ballSize: 1.08, arrangement: 'opposite', crownStart: 0, crownShape: 'free', leafCluster: 1, lignification: 0, leafShape: 'ovate', leafSize: 1, leafDensity: 0.9, leafDroop: 0.3 },
    shape: { minSegments: 3, maxSegments: 10, segmentLength: 0.22, branchLength: 0.6, basalBuds: 0, maxOrder: 2, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.3, tipRadius: 0.008 },
  },
  shrub: {
    settings: { height: 0.5, branching: 0.8, gnarl: 0.35, growthDirection: 0.35, branchAngle: 55, thickness: 1.1, ballSize: 1.06, arrangement: 'spiral', crownStart: 0, crownShape: 'free', leafCluster: 1, lignification: 0.6, leafShape: 'lanceolate', leafSize: 1, leafDensity: 0.85, leafDroop: 0.35 },
    shape: { minSegments: 4, maxSegments: 12, segmentLength: 0.24, branchLength: 0.8, basalBuds: 2, maxOrder: 3, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.28, tipRadius: 0.009 },
  },
  bamboo: {
    settings: { height: 0.7, branching: 0.3, gnarl: 0.03, growthDirection: 0.8, branchAngle: 30, thickness: 1.4, ballSize: 1.15, arrangement: 'alternate', crownStart: 0, crownShape: 'free', leafCluster: 1, lignification: 0, leafShape: 'grass', leafSize: 1, leafDensity: 0.8, leafDroop: 0.5 },
    shape: { minSegments: 5, maxSegments: 14, segmentLength: 0.34, branchLength: 0.35, basalBuds: 0, maxOrder: 1, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.65, tipRadius: 0.012 },
  },
  sapling: {
    settings: { height: 0.65, branching: 0.65, gnarl: 0.3, growthDirection: 0.4, branchAngle: 50, thickness: 1.3, ballSize: 1.05, arrangement: 'alternate', crownStart: 0, crownShape: 'free', leafCluster: 1, lignification: 0.8, leafShape: 'heart', leafSize: 1, leafDensity: 0.75, leafDroop: 0.4 },
    shape: { minSegments: 5, maxSegments: 14, segmentLength: 0.28, branchLength: 0.7, basalBuds: 0, maxOrder: 3, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.28, tipRadius: 0.01 },
  },
  broadleaf: {
    settings: { height: 0.6, branching: 0.85, gnarl: 0.3, growthDirection: 0.25, branchAngle: 55, thickness: 1.2, ballSize: 1.03, arrangement: 'spiral', crownStart: 0.3, crownShape: 'round', leafCluster: 5, lignification: 0.93, leafShape: 'ovate', leafSize: 1, leafDensity: 0.9, leafDroop: 0.3 },
    shape: { minSegments: 10, maxSegments: 20, segmentLength: 0.4, branchLength: 0.6, basalBuds: 0, maxOrder: 3, leafReach: 3, directedOrder: 1, directedSegments: 2, leafLength: 0.3, tipRadius: 0.011 },
  },
  spruce: {
    settings: { height: 0.6, branching: 0.95, gnarl: 0.06, growthDirection: -0.15, branchAngle: 80, thickness: 1.1, ballSize: 1, arrangement: 'opposite', crownStart: 0.12, crownShape: 'cone', leafCluster: 2, lignification: 0.93, leafShape: 'needles', leafSize: 1, leafDensity: 1, leafDroop: 0.2 },
    shape: { minSegments: 16, maxSegments: 34, segmentLength: 0.24, branchLength: 0.3, basalBuds: 0, maxOrder: 2, leafReach: 4, directedOrder: 1, directedSegments: 1, leafLength: 0.4, tipRadius: 0.01 },
  },
  willow: {
    settings: { height: 0.6, branching: 0.85, gnarl: 0.25, growthDirection: -0.95, branchAngle: 50, thickness: 1.3, ballSize: 1.02, arrangement: 'spiral', crownStart: 0.3, crownShape: 'round', leafCluster: 3, lignification: 0.85, leafShape: 'lanceolate', leafSize: 1, leafDensity: 0.95, leafDroop: 0.7 },
    shape: { minSegments: 8, maxSegments: 14, segmentLength: 0.4, branchLength: 0.6, basalBuds: 0, maxOrder: 2, leafReach: 3, directedOrder: 2, directedSegments: 9, leafLength: 0.26, tipRadius: 0.009 },
  },
};
