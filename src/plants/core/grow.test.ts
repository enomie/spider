import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { growPlant, placeLeaves, PLANT_PRESETS, PRESET_NAMES, type PlantDefinition, type PlantNode, type PlantSettings } from './';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

function withSettings(settings: Partial<PlantSettings>, preset = PLANT_PRESETS.shrub): PlantDefinition {
  return { shape: preset.shape, settings: { ...preset.settings, ...settings } };
}

/** average of a measure over several individuals */
function average(settings: Partial<PlantSettings>, measure: (nodes: PlantNode[]) => number): number {
  return SEEDS.reduce((sum, seed) => sum + measure(growPlant(withSettings(settings), seed)), 0) / SEEDS.length;
}

const heading = (nodes: PlantNode[], node: PlantNode): Vector3 =>
  node.position.clone().sub(nodes[node.parent]!.position).normalize();

/** angle between each segment above the first and the one below, for first segments of branches or for the rest */
function bend(nodes: PlantNode[], isBranchStart: boolean): number {
  const angles = nodes
    .filter((node) => node.parent > 0 && (nodes[node.parent]!.order !== node.order) === isBranchStart)
    .map((node) => heading(nodes, node).angleTo(heading(nodes, nodes[node.parent]!)));
  return angles.reduce((sum, angle) => sum + angle, 0) / angles.length;
}

describe('growPlant', () => {
  it('gives the same plant for the same seed and another for another seed', () => {
    expect(growPlant(PLANT_PRESETS.shrub, 7)).toEqual(growPlant(PLANT_PRESETS.shrub, 7));
    expect(growPlant(PLANT_PRESETS.shrub, 7)).not.toEqual(growPlant(PLANT_PRESETS.shrub, 8));
  });

  it.each(PRESET_NAMES)('keeps the rules for %s, also at the extremes', (name) => {
    for (const growthDirection of [-1, 0, 1]) {
      const definition = withSettings({ growthDirection, branching: 1, height: 1, gnarl: 1 }, PLANT_PRESETS[name]);
      const nodes = growPlant(definition, 3);
      const branches = nodes.map(() => 0);
      for (const node of nodes) {
        expect(node.position.y).toBeGreaterThanOrEqual(0);
        if (node.parent < 0) continue;
        const parent = nodes[node.parent]!;
        expect(node.radius).toBeLessThan(parent.radius);
        expect(node.baseRadius).toBeLessThanOrEqual(parent.radius);
        expect(node.baseRadius).toBeGreaterThanOrEqual(node.radius);
        if (node.order > parent.order) branches[node.parent]! += 1;
      }
      expect(Math.max(...branches)).toBeLessThanOrEqual(2);
    }
  });

  it('lets a shrub branch from the ground', () => {
    const nodes = growPlant(withSettings({ branching: 1 }), 1);
    expect(nodes.filter((node) => node.parent === 0 && node.order === 1)).toHaveLength(2);
  });

  it('grows taller with height', () => {
    const top = (nodes: PlantNode[]) => Math.max(...nodes.map((node) => node.position.y));
    expect(average({ height: 0.9 }, top)).toBeGreaterThan(average({ height: 0.2 }, top));
  });

  it('has a single stem without branching and more nodes with it', () => {
    expect(growPlant(withSettings({ branching: 0 }), 1).every((node) => node.order === 0)).toBe(true);
    const count = (nodes: PlantNode[]) => nodes.length;
    expect(average({ branching: 0.9 }, count)).toBeGreaterThan(average({ branching: 0.3 }, count));
  });

  it('is straight without gnarl and kinks with it', () => {
    expect(bend(growPlant(withSettings({ gnarl: 0, branching: 0 }), 1), false)).toBeCloseTo(0);
    expect(average({ gnarl: 0.9 }, (nodes) => bend(nodes, false))).toBeGreaterThan(
      average({ gnarl: 0.1 }, (nodes) => bend(nodes, false)),
    );
  });

  it('points branches up or down with the growth direction', () => {
    const rise = (nodes: PlantNode[]) => {
      const branch = nodes.filter((node) => node.order > 0);
      return branch.reduce((sum, node) => sum + heading(nodes, node).y, 0) / branch.length;
    };
    expect(average({ growthDirection: 1 }, rise)).toBeGreaterThan(average({ growthDirection: 0 }, rise));
    expect(average({ growthDirection: -1 }, rise)).toBeLessThan(average({ growthDirection: 0 }, rise));
  });

  it('opens branches with the branch angle', () => {
    const open = (nodes: PlantNode[]) => bend(nodes, true);
    expect(average({ branchAngle: 80, gnarl: 0 }, open)).toBeGreaterThan(average({ branchAngle: 20, gnarl: 0 }, open));
  });

  it('gets thicker with thickness', () => {
    const stem = (nodes: PlantNode[]) => nodes[0]!.radius;
    expect(average({ thickness: 2 }, stem)).toBeGreaterThan(average({ thickness: 0.5 }, stem));
  });

  it('sizes the balls with the ball size, without touching the stem', () => {
    const small = growPlant(withSettings({ ballSize: 1 }), 1);
    const large = growPlant(withSettings({ ballSize: 1.6 }), 1);
    expect(large[1]!.ballRadius).toBeGreaterThan(small[1]!.ballRadius);
    expect(large[1]!.radius).toBeCloseTo(small[1]!.radius);
  });

  it('places leaves by the leaf arrangement', () => {
    const leaves = (arrangement: PlantSettings['arrangement']) =>
      growPlant(withSettings({ arrangement }), 1)[1]!.leafDirections.length;
    expect(leaves('opposite')).toBe(2);
    expect(leaves('alternate')).toBe(1);
    expect(leaves('spiral')).toBe(1);
  });

  it('stands on the mount the host passes in', () => {
    const mount = { point: new Vector3(5, 2, -3), up: new Vector3(1, 0, 0) };
    const nodes = growPlant(withSettings({ branching: 0, gnarl: 0 }), 1, mount);
    expect(nodes[0]!.position.distanceTo(mount.point)).toBeCloseTo(0);
    expect(heading(nodes, nodes.at(-1)!).distanceTo(mount.up)).toBeCloseTo(0);
  });
});

describe('plant kinds', () => {
  it('has at least ten', () => {
    expect(PRESET_NAMES.length).toBeGreaterThanOrEqual(10);
  });

  it.each(['fern', 'tussock'] as const)('%s spreads long leaves from a stem far shorter than they are', (name) => {
    const definition = PLANT_PRESETS[name];
    const nodes = growPlant(definition, 1);
    const stem = Math.max(...nodes.map((node) => node.position.y));
    const leaves = placeLeaves(nodes, definition, 1);
    expect(leaves.length).toBeGreaterThan(8);
    expect(Math.max(...leaves.map((leaf) => leaf.size))).toBeGreaterThan(2 * stem);
  });
});


describe('rosettes', () => {
  it.each(['fern', 'tussock'] as const)('%s has leaves of very different length, lean and twist', (name) => {
    const definition = PLANT_PRESETS[name];
    const leaves = placeLeaves(growPlant(definition, 1), definition, 1);
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
    const sizes = leaves.map((leaf) => leaf.size);
    expect(Math.min(...sizes)).toBeLessThan(0.6 * Math.max(...sizes));
    expect(spread(leaves.map((leaf) => leaf.direction.angleTo(leaf.along)))).toBeGreaterThan(0.9);
    expect(spread(leaves.map((leaf) => leaf.roll ?? 0))).toBeGreaterThan(0.6);
  });
});

describe('stem girth', () => {
  it('thickens the foot of the stem and leaves the branches as they are', () => {
    const broadleaf = PLANT_PRESETS.broadleaf;
    const plain = growPlant(broadleaf, 3);
    const stout = growPlant({ ...broadleaf, shape: { ...broadleaf.shape, stemGirth: 2 } }, 3);
    expect(stout[0]!.radius).toBeCloseTo(plain[0]!.radius * 2);
    const branches = (nodes: typeof plain) => nodes.filter((node) => node.order > 0).map((node) => node.radius);
    expect(branches(stout)).toEqual(branches(plain));
  });
});
