import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { growPlant, placeLeaves, PLANT_PRESETS, type PlantNode, type PlantSettings, type PresetName } from './';

function definitionOf(name: PresetName, settings: Partial<PlantSettings> = {}) {
  const preset = PLANT_PRESETS[name];
  return { ...preset, settings: { ...preset.settings, ...settings } };
}

/** every branch of the stem with the height of its start and its number of segments */
function limbs(nodes: PlantNode[]): { height: number; length: number }[] {
  return nodes.flatMap((node, index) => {
    if (node.order !== 1 || nodes[node.parent]!.order !== 0) return [];
    let length = 1;
    let last = index;
    for (let next = index + 1; next < nodes.length; next++) {
      if (nodes[next]!.parent === last && nodes[next]!.order === 1) {
        length++;
        last = next;
      }
    }
    return [{ height: nodes[node.parent]!.position.y, length }];
  });
}

const top = (nodes: PlantNode[]) => Math.max(...nodes.map((node) => node.position.y));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('trees', () => {
  it.each(['broadleaf', 'spruce', 'willow'] as const)('%s is much taller than a shrub and stays in bounds', (name) => {
    const nodes = growPlant(PLANT_PRESETS[name], 1);
    expect(top(nodes)).toBeGreaterThan(2 * top(growPlant(PLANT_PRESETS.shrub, 1)));
    expect(nodes.length).toBeGreaterThan(200);
    expect(nodes.length).toBeLessThan(6000);
  });

  it('scales as a whole, leaves included', () => {
    const mount = { point: new Vector3(), up: new Vector3(0, 1, 0), scale: 3 };
    const [small, large] = [growPlant(PLANT_PRESETS.broadleaf, 1), growPlant(PLANT_PRESETS.broadleaf, 1, mount)];
    expect(top(large)).toBeCloseTo(3 * top(small));
    const leaf = (nodes: PlantNode[]) => placeLeaves(nodes, PLANT_PRESETS.broadleaf, 1);
    expect(leaf(large)).toHaveLength(leaf(small).length);
    expect(leaf(large)[9]!.size).toBeCloseTo(3 * leaf(small)[9]!.size);
  });

  it('keeps the stem bare below the crown start', () => {
    const lowest = (crownStart: number) =>
      Math.min(...limbs(growPlant(definitionOf('broadleaf', { crownStart }), 1)).map((limb) => limb.height));
    expect(lowest(0.5)).toBeGreaterThan(lowest(0.1) + 1);
  });

  it('has long limbs below and short ones above in a cone crown', () => {
    const all = limbs(growPlant(PLANT_PRESETS.spruce, 1)).sort((a, b) => a.height - b.height);
    const third = Math.floor(all.length / 3);
    expect(mean(all.slice(0, third).map((limb) => limb.length))).toBeGreaterThan(
      2 * mean(all.slice(-third).map((limb) => limb.length)),
    );
  });

  it('lets the twigs of a willow hang while its limbs rise', () => {
    const nodes = growPlant(PLANT_PRESETS.willow, 1);
    const rise = (order: number) =>
      mean(nodes.filter((node) => node.order === order)
        .map((node) => node.position.clone().sub(nodes[node.parent]!.position).normalize().dot(new Vector3(0, 1, 0))));
    expect(rise(1)).toBeGreaterThan(0);
    expect(rise(2)).toBeLessThan(-0.3);
  });

  it('adds leaves with the cluster size and keeps them off the trunk', () => {
    const count = (leafCluster: number) => {
      const definition = definitionOf('broadleaf', { leafCluster });
      const nodes = growPlant(definition, 1);
      return placeLeaves(nodes, definition, 1);
    };
    expect(count(5).length).toBeGreaterThan(2 * count(1).length);
    const trunk = growPlant(PLANT_PRESETS.broadleaf, 1)[0]!.radius;
    for (const leaf of count(5)) expect(leaf.position.length()).toBeGreaterThan(trunk);
  });
});

describe('conifers', () => {
  it.each(['spruce', 'pine'] as const)('%s does not set its limbs in an even cross', (name) => {
    const nodes = growPlant(PLANT_PRESETS[name], 1);
    const turns = nodes
      .filter((node) => node.order === 1 && nodes[node.parent]!.order === 0)
      .map((node) => {
        const way = node.position.clone().sub(nodes[node.parent]!.position);
        return Math.atan2(way.z, way.x);
      });
    // one if all limbs stand a quarter turn apart, near zero if they point anywhere
    const evenness = Math.hypot(
      turns.reduce((sum, turn) => sum + Math.cos(4 * turn), 0),
      turns.reduce((sum, turn) => sum + Math.sin(4 * turn), 0),
    ) / turns.length;
    expect(evenness).toBeLessThan(0.6);
  });
});
