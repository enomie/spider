import type { PlantDefinition } from './plant-definition';

export const PRESET_NAMES = ['herb', 'shrub', 'bamboo', 'sapling', 'broadleaf', 'spruce', 'willow', 'birch', 'pine', 'fern', 'tussock'] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

export const PLANT_PRESETS: Record<PresetName, PlantDefinition> = {
  herb: {
    settings: { height: 0.4, branching: 0.45, gnarl: 0.15, growthDirection: 0.55, branchAngle: 45, thickness: 1, ballSize: 1.08, arrangement: 'opposite', crownStart: 0, crownShape: 'free', leafCluster: 4, lignification: 0, leafShape: 'ovate', leafSize: 1, leafDensity: 1, leafDroop: 0.3, blossomShape: 'daisy', blossomColor: '#f4f1e4', blossomDensity: 0.5, blossomSize: 1, fruitShape: 'berries', fruitColor: '#7a2a5e', fruitDensity: 0, fruitSize: 1 },
    shape: { minSegments: 3, maxSegments: 10, segmentLength: 0.22, branchLength: 0.6, basalBuds: 0, maxOrder: 2, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.3, tipRadius: 0.008, blossomLength: 0.15, fruitLength: 0.14 },
  },
  shrub: {
    settings: { height: 0.5, branching: 0.8, gnarl: 0.35, growthDirection: 0.35, branchAngle: 55, thickness: 1.1, ballSize: 1.06, arrangement: 'spiral', crownStart: 0, crownShape: 'free', leafCluster: 3, lignification: 0.6, leafShape: 'lanceolate', leafSize: 1, leafDensity: 1, leafDroop: 0.35, blossomShape: 'star', blossomColor: '#e86a9a', blossomDensity: 0.3, blossomSize: 1, fruitShape: 'berries', fruitColor: '#c8202c', fruitDensity: 0.25, fruitSize: 1 },
    shape: { minSegments: 4, maxSegments: 12, segmentLength: 0.24, branchLength: 0.8, basalBuds: 2, maxOrder: 3, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.28, tipRadius: 0.009, blossomLength: 0.14, fruitLength: 0.15 },
  },
  bamboo: {
    settings: { height: 0.7, branching: 0.3, gnarl: 0.03, growthDirection: 0.8, branchAngle: 30, thickness: 1.4, ballSize: 1.15, arrangement: 'alternate', crownStart: 0, crownShape: 'free', leafCluster: 3, lignification: 0, leafShape: 'grass', leafSize: 1, leafDensity: 1, leafDroop: 0.5, blossomShape: 'star', blossomColor: '#f4f1e4', blossomDensity: 0, blossomSize: 1, fruitShape: 'berries', fruitColor: '#c8202c', fruitDensity: 0, fruitSize: 1 },
    shape: { minSegments: 5, maxSegments: 14, segmentLength: 0.34, branchLength: 0.35, basalBuds: 0, maxOrder: 1, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.65, tipRadius: 0.012 },
  },
  sapling: {
    settings: { height: 0.65, branching: 0.65, gnarl: 0.3, growthDirection: 0.4, branchAngle: 50, thickness: 1.3, ballSize: 1.05, arrangement: 'alternate', crownStart: 0, crownShape: 'free', leafCluster: 3, lignification: 0.8, leafShape: 'heart', leafSize: 1, leafDensity: 1, leafDroop: 0.4, blossomShape: 'star', blossomColor: '#f7e9ee', blossomDensity: 0.4, blossomSize: 1, fruitShape: 'round', fruitColor: '#e0a526', fruitDensity: 0.12, fruitSize: 1 },
    shape: { minSegments: 5, maxSegments: 14, segmentLength: 0.28, branchLength: 0.7, basalBuds: 0, maxOrder: 3, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.28, tipRadius: 0.01, blossomLength: 0.14, fruitLength: 0.14 },
  },
  broadleaf: {
    settings: { height: 0.6, branching: 0.85, gnarl: 0.3, growthDirection: 0.25, branchAngle: 55, thickness: 1.2, ballSize: 1.03, arrangement: 'spiral', crownStart: 0.3, crownShape: 'round', leafCluster: 5, lignification: 0.93, leafShape: 'ovate', leafSize: 1, leafDensity: 0.9, leafDroop: 0.3, blossomShape: 'star', blossomColor: '#f7e9ee', blossomDensity: 0.4, blossomSize: 1, fruitShape: 'round', fruitColor: '#c4321f', fruitDensity: 0.16, fruitSize: 1 },
    shape: { minSegments: 10, maxSegments: 20, segmentLength: 0.4, branchLength: 0.6, basalBuds: 0, maxOrder: 3, leafReach: 3, directedOrder: 1, directedSegments: 2, leafLength: 0.3, tipRadius: 0.011, blossomLength: 0.19, fruitLength: 0.19 },
  },
  spruce: {
    settings: { height: 0.6, branching: 0.95, gnarl: 0.06, growthDirection: -0.15, branchAngle: 80, thickness: 1.1, ballSize: 1, arrangement: 'opposite', crownStart: 0.12, crownShape: 'cone', leafCluster: 2, lignification: 0.93, leafShape: 'needles', leafSize: 1, leafDensity: 1, leafDroop: 0.2, blossomShape: 'catkin', blossomColor: '#c9b23a', blossomDensity: 0, blossomSize: 1, fruitShape: 'cone', fruitColor: '#a8642c', fruitDensity: 0.3, fruitSize: 1 },
    shape: { minSegments: 16, maxSegments: 34, segmentLength: 0.24, branchLength: 0.3, basalBuds: 0, maxOrder: 2, leafReach: 4, directedOrder: 1, directedSegments: 1, leafLength: 0.4, tipRadius: 0.01, fruitLength: 0.5, irregularity: 0.8 },
  },
  willow: {
    settings: { height: 0.6, branching: 0.85, gnarl: 0.25, growthDirection: -0.95, branchAngle: 50, thickness: 1.3, ballSize: 1.02, arrangement: 'spiral', crownStart: 0.3, crownShape: 'round', leafCluster: 3, lignification: 0.85, leafShape: 'lanceolate', leafSize: 1, leafDensity: 0.95, leafDroop: 0.7, blossomShape: 'catkin', blossomColor: '#f2df3c', blossomDensity: 0.5, blossomSize: 1, fruitShape: 'berries', fruitColor: '#c8202c', fruitDensity: 0, fruitSize: 1 },
    shape: { minSegments: 8, maxSegments: 14, segmentLength: 0.4, branchLength: 0.6, basalBuds: 0, maxOrder: 2, leafReach: 3, directedOrder: 2, directedSegments: 9, leafLength: 0.26, tipRadius: 0.009, blossomLength: 0.26 },
  },
  birch: {
    settings: { height: 0.65, branching: 0.75, gnarl: 0.12, growthDirection: -0.55, branchAngle: 42, thickness: 0.95, ballSize: 1.01, arrangement: 'spiral', crownStart: 0.35, crownShape: 'round', leafCluster: 4, lignification: 0.95, leafShape: 'heart', leafSize: 0.7, leafDensity: 0.85, leafDroop: 0.55, blossomShape: 'catkin', blossomColor: '#d9a84e', blossomDensity: 0.4, blossomSize: 1, fruitShape: 'berries', fruitColor: '#c8202c', fruitDensity: 0, fruitSize: 1 },
    shape: { minSegments: 10, maxSegments: 20, segmentLength: 0.4, branchLength: 0.45, basalBuds: 0, maxOrder: 3, leafReach: 3, directedOrder: 2, directedSegments: 3, leafLength: 0.26, tipRadius: 0.009, blossomLength: 0.3, bark: 'birch' },
  },
  pine: {
    settings: { height: 0.65, branching: 0.8, gnarl: 0.18, growthDirection: 0.15, branchAngle: 72, thickness: 1.25, ballSize: 1.02, arrangement: 'opposite', crownStart: 0.55, crownShape: 'umbrella', leafCluster: 4, lignification: 0.95, leafShape: 'needles', leafSize: 1.3, leafDensity: 1, leafDroop: 0.1, blossomShape: 'catkin', blossomColor: '#c9b23a', blossomDensity: 0, blossomSize: 1, fruitShape: 'cone', fruitColor: '#7d5230', fruitDensity: 0.3, fruitSize: 1 },
    shape: { minSegments: 12, maxSegments: 22, segmentLength: 0.34, branchLength: 0.32, basalBuds: 0, maxOrder: 2, leafReach: 4, directedOrder: 1, directedSegments: 2, leafLength: 0.42, tipRadius: 0.011, fruitLength: 0.34, irregularity: 0.8, bark: 'pine' },
  },
  fern: {
    settings: { height: 0.5, branching: 0, gnarl: 0, growthDirection: 0.5, branchAngle: 45, thickness: 1, ballSize: 1, arrangement: 'spiral', crownStart: 0, crownShape: 'free', leafCluster: 8, lignification: 0, leafShape: 'frond', leafSize: 1, leafDensity: 1, leafDroop: 0.6, blossomShape: 'star', blossomColor: '#f4f1e4', blossomDensity: 0, blossomSize: 1, fruitShape: 'berries', fruitColor: '#c8202c', fruitDensity: 0, fruitSize: 1 },
    shape: { minSegments: 3, maxSegments: 3, segmentLength: 0.03, branchLength: 0, basalBuds: 0, maxOrder: 0, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.75, tipRadius: 0.008, isRosette: true },
  },
  tussock: {
    settings: { height: 0.5, branching: 0, gnarl: 0, growthDirection: 0.5, branchAngle: 45, thickness: 1, ballSize: 1, arrangement: 'spiral', crownStart: 0, crownShape: 'free', leafCluster: 8, lignification: 0, leafShape: 'grass', leafSize: 1, leafDensity: 1, leafDroop: 0.45, blossomShape: 'star', blossomColor: '#f4f1e4', blossomDensity: 0, blossomSize: 1, fruitShape: 'berries', fruitColor: '#c8202c', fruitDensity: 0, fruitSize: 1 },
    shape: { minSegments: 6, maxSegments: 6, segmentLength: 0.012, branchLength: 0, basalBuds: 0, maxOrder: 0, leafReach: 100, directedOrder: 1, directedSegments: 1, leafLength: 0.7, tipRadius: 0.005, isRosette: true },
  },
};
