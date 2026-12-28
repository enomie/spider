import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { blastPlant, breakPlant, damagePlant, durabilityOf, growPlant, hitPlant, movePlant, placeLeaves, placeOrgans, PLANT_PRESETS, thinPlant, type GrownPlant, type PlantNode } from './';

const definition = {
  ...PLANT_PRESETS.shrub,
  settings: { ...PLANT_PRESETS.shrub.settings, blossomDensity: 0.8, fruitDensity: 0.5 },
};
const grow = (): GrownPlant => {
  const nodes = growPlant(definition, 4);
  return { nodes, leaves: placeLeaves(nodes, definition, 4), organs: placeOrgans(nodes, definition, 4) };
};
/** whether `index` is `from` or grows out of it */
const isCarried = (nodes: readonly PlantNode[], index: number, from: number): boolean =>
  index === from || (index > from && isCarried(nodes, nodes[index]!.parent, from));
/** a branch with more on it than itself */
const forkOf = ({ nodes }: GrownPlant) =>
  nodes.findIndex((node, i) => node.order > 0 && nodes.filter((_, j) => isCarried(nodes, j, i)).length > 3);
const isTree = (nodes: readonly PlantNode[]) => nodes.every((node, i) => (i === 0 ? node.parent === -1 : node.parent >= 0 && node.parent < i));

describe('leaves and organs', () => {
  it('know the plant node they sit on', () => {
    const { nodes, leaves, organs = [] } = grow();
    expect(leaves.length).toBeGreaterThan(0);
    expect(organs.length).toBeGreaterThan(0);
    for (const { node, position } of [...leaves, ...organs]) {
      const segment = nodes[node]!.position.distanceTo(nodes[nodes[node]!.parent]!.position);
      expect(position.distanceTo(nodes[node]!.position)).toBeLessThan(segment + nodes[node]!.radius);
    }
  });

  it('keep a node that is still there after moving and thinning', () => {
    const plant = grow();
    expect(movePlant(plant, new Vector3(1, 0, 2), 1).leaves.map((leaf) => leaf.node)).toEqual(plant.leaves.map((leaf) => leaf.node));
    const thin = thinPlant(plant, plant.nodes[0]!.radius / 3, 3);
    expect(thin.nodes.length).toBeLessThan(plant.nodes.length);
    for (const { node } of [...thin.leaves, ...thin.organs!]) expect(thin.nodes[node]).toBeDefined();
  });
});

describe('hitPlant', () => {
  const plant = grow();
  /** toward the middle of the segment below `node`, from far to the side */
  const shootAt = (node: number) => {
    const { position, parent } = plant.nodes[node]!;
    const middle = position.clone().lerp(plant.nodes[parent]!.position, 0.5);
    const origin = middle.clone().add(new Vector3(20, 0, 0));
    return { middle, hit: hitPlant(plant.nodes, origin, new Vector3(-1, 0, 0)) };
  };

  it('finds the segment the shot meets', () => {
    const { middle, hit } = shootAt(1);
    expect(hit!.point.distanceTo(middle)).toBeLessThan(plant.nodes[1]!.baseRadius * 2);
    expect(hit!.distance).toBeCloseTo(20, 0);
  });

  it('reports the hit on the surface of thick wood, not in its middle', () => {
    const big = growPlant(PLANT_PRESETS.broadleaf, 3, { point: new Vector3(), up: new Vector3(0, 1, 0), scale: 6 });
    const middle = big[0]!.position.clone().lerp(big[1]!.position, 0.5);
    const hit = hitPlant(big.slice(0, 2), middle.clone().add(new Vector3(20, 0, 0)), new Vector3(-1, 0, 0))!;
    expect(hit.point.distanceTo(middle)).toBeGreaterThan(big[1]!.radius * 0.8);
    expect(hit.distance).toBeCloseTo(hit.point.distanceTo(middle.clone().add(new Vector3(20, 0, 0))));
  });

  it('misses beside the plant', () => {
    expect(hitPlant(plant.nodes, new Vector3(50, 1, 50), new Vector3(0, 0, 1))).toBeNull();
  });
});

describe('durability', () => {
  it('grows with the thickness, and a twig takes one hit', () => {
    expect(durabilityOf(0.05)).toBe(1);
    expect(durabilityOf(0.6)).toBeGreaterThan(durabilityOf(0.3));
    expect(durabilityOf(1.2)).toBeGreaterThan(durabilityOf(0.6));
  });

  it('breaks a segment with its last hit, without changing the plant given', () => {
    let plant: GrownPlant = grow();
    const needed = durabilityOf(plant.nodes[1]!.baseRadius * 10);
    const thick = { ...plant, nodes: plant.nodes.map((node) => ({ ...node, baseRadius: node.baseRadius * 10 })) };
    plant = thick;
    expect(needed).toBeGreaterThan(2);
    for (let shot = 1; shot <= needed; shot++) {
      const result = damagePlant(plant, 1);
      expect(result.isBroken).toBe(shot === needed);
      plant = result.plant;
    }
    expect(thick.nodes[1]!.hits).toBeUndefined();
  });

  it('keeps the hits of the wood that stays after a break', () => {
    const plant = grow();
    const thick = { ...plant, nodes: plant.nodes.map((node) => ({ ...node, baseRadius: 1 })) };
    const damaged = damagePlant(thick, 1).plant;
    expect(breakPlant(damaged, forkOf(damaged))!.stump.nodes[1]!.hits).toBe(1);
  });
});

describe('breakPlant', () => {
  it('parts the plant into a stump and a broken piece without losing anything', () => {
    const plant = grow();
    const at = forkOf(plant);
    const { stump, piece } = breakPlant(plant, at)!;
    const carried = plant.nodes.filter((_, i) => isCarried(plant.nodes, i, at)).length;
    // the piece gets a node of its own at the break
    expect(piece.nodes).toHaveLength(carried + 1);
    expect(stump.nodes).toHaveLength(plant.nodes.length - carried);
    expect(isTree(stump.nodes)).toBe(true);
    expect(isTree(piece.nodes)).toBe(true);
    expect(piece.nodes[0]!.position).toEqual(plant.nodes[plant.nodes[at]!.parent]!.position);
    expect(stump.leaves.length + piece.leaves.length).toBe(plant.leaves.length);
    expect(stump.organs!.length + piece.organs!.length).toBe(plant.organs!.length);
  });

  it('keeps leaves and organs on their wood', () => {
    const plant = grow();
    const { stump, piece } = breakPlant(plant, forkOf(plant))!;
    for (const part of [stump, piece]) {
      for (const leaf of part.leaves) {
        const original = plant.leaves.find((other) => other.position === leaf.position)!;
        expect(part.nodes[leaf.node]!.position).toBe(plant.nodes[original.node]!.position);
      }
    }
  });

  it('leaves the plant it was given as it was', () => {
    const plant = grow();
    breakPlant(plant, 1);
    expect(plant).toEqual(grow());
  });

  it('leaves only the foot of a stem cut at the bottom, and cannot break the root', () => {
    const plant = grow();
    expect(breakPlant(plant, 1)!.stump.nodes.length).toBeGreaterThanOrEqual(1);
    expect(breakPlant(plant, 0)).toBeNull();
    expect(breakPlant(plant, plant.nodes.length)).toBeNull();
  });
});

describe('blasting a plant', () => {
  const nodes = growPlant(PLANT_PRESETS.broadleaf, 3);
  const plant: GrownPlant = { nodes, leaves: placeLeaves(nodes, PLANT_PRESETS.broadleaf, 3), organs: [] };
  const low = nodes.findIndex((node) => node.order === 0 && node.position.y > 0.8);

  it('leaves a plant out of reach alone', () => {
    const { stump, breaks } = blastPlant(plant, new Vector3(100, 0, 0), 2, 20);
    expect(stump).toBe(plant);
    expect(breaks).toHaveLength(0);
  });

  it('breaks what it reaches at the lowest place and counts no more than the hits given', () => {
    const { stump, breaks } = blastPlant(plant, nodes[low]!.position, 0.3, 1000);
    expect(breaks.length).toBeGreaterThan(0);
    expect(stump.nodes.every((node) => node.position.y < nodes[low]!.position.y + 0.5)).toBe(true);
    expect(stump.nodes.length + breaks.reduce((sum, { piece }) => sum + piece.nodes.length - 1, 0)).toBe(nodes.length);
    const big = growPlant(PLANT_PRESETS.broadleaf, 3, { point: new Vector3(), up: new Vector3(0, 1, 0), scale: 6 });
    const weak = blastPlant({ nodes: big, leaves: [] }, big[1]!.position, 0.01, 1);
    expect(weak.breaks).toHaveLength(0);
    expect(weak.stump.nodes.some((node) => node.hits === 1)).toBe(true);
  });
});

describe('a broken end', () => {
  it('is marked as cut where a shoot goes on no further, so it stays thick', () => {
    const nodes = growPlant(PLANT_PRESETS.broadleaf, 3);
    const at = nodes.findIndex((node) => node.order === 0 && node.parent > 1);
    const { stump, piece } = breakPlant({ nodes, leaves: [] }, at)!;
    const end = stump.nodes.find((node) => node.position === nodes[nodes[at]!.parent]!.position)!;
    expect(end.isCut).toBe(true);
    expect(piece.nodes.some((node) => node.isCut)).toBe(false);
  });
});

describe('shattering the hit segment', () => {
  const nodes = growPlant(PLANT_PRESETS.broadleaf, 3);
  const at = nodes.findIndex((node) => node.order === 0 && node.parent > 1);
  const { stump, piece } = breakPlant({ nodes, leaves: [] }, at, { isShattered: true })!;

  it('takes just that segment out; what was above it becomes the piece', () => {
    expect(piece.nodes[0]!.position).toBe(nodes[at]!.position);
    expect(piece.nodes[0]!.parent).toBe(-1);
    expect(isTree(piece.nodes)).toBe(true);
    expect(stump.nodes.length + piece.nodes.length).toBe(nodes.length);
    expect(stump.nodes.some((node) => node.position === nodes[at]!.position)).toBe(false);
  });

  it('marks both open ends as cut', () => {
    expect(piece.nodes[0]!.isCut).toBe(true);
    expect(stump.nodes.find((node) => node.position === nodes[nodes[at]!.parent]!.position)!.isCut).toBe(true);
  });
});
