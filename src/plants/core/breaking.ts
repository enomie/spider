import { Ray, Vector3 } from 'three';
import type { PlantNode } from './grow';
import type { GrownPlant } from './move';

export interface PlantHit {
  /** the plant node whose segment from its parent was hit */
  node: number;
  /** along the shot */
  distance: number;
  point: Vector3;
}

/** radius that breaks with about one hit, and how fast the durability grows beyond it */
const DURABILITY = { radius: 0.2, growth: 1.5 };

/** Hits a plant segment of this radius takes before it breaks. */
export function durabilityOf(radius: number): number {
  return Math.max(1, Math.round((radius / DURABILITY.radius) ** DURABILITY.growth));
}

/** One hit on the segment below `at`. Returns the plant with that hit counted, and whether it was one too many. */
export function damagePlant(plant: GrownPlant, at: number): { plant: GrownPlant; isBroken: boolean } {
  const hit = plant.nodes.at(at);
  if (!hit || at < 0 || hit.parent < 0) return { plant, isBroken: false };
  const hits = (hit.hits ?? 0) + 1;
  return {
    plant: { ...plant, nodes: plant.nodes.map((node) => (node === hit ? { ...node, hits } : node)) },
    isBroken: hits >= durabilityOf(hit.baseRadius),
  };
}

/** The first plant segment a shot meets, or null. `margin` widens the wood, so thin parts can still be hit. */
export function hitPlant(nodes: readonly PlantNode[], origin: Vector3, direction: Vector3, margin = 0): PlantHit | null {
  const ray = new Ray(origin, direction.clone().normalize());
  const onRay = new Vector3();
  const onSegment = new Vector3();
  let nearest: PlantHit | null = null;
  for (let node = 1; node < nodes.length; node++) {
    const { position, parent, radius, baseRadius } = nodes[node]!;
    const from = nodes[parent]!.position;
    const miss = Math.sqrt(ray.distanceSqToSegment(from, position, onRay, onSegment));
    const share = from.distanceTo(onSegment) / Math.max(1e-6, from.distanceTo(position));
    if (miss > baseRadius + (radius - baseRadius) * share + margin) continue;
    const distance = onRay.distanceTo(origin);
    if (!nearest || distance < nearest.distance) nearest = { node, distance, point: onRay.clone() };
  }
  return nearest;
}

/**
 * Breaks a plant at the segment below `at`: that segment and all it carries become the broken piece, which starts with a
 * node of its own at the break. Both parts are plants; the given one stays unchanged. Null if there is no segment.
 */
export function breakPlant({ nodes, leaves, organs = [] }: GrownPlant, at: number): { stump: GrownPlant; piece: GrownPlant } | null {
  const broken = nodes.at(at);
  if (!broken || at < 0 || broken.parent < 0) return null;
  const width = broken.baseRadius;
  const foot: PlantNode = { ...nodes[broken.parent]!, parent: -1, radius: width, baseRadius: width, ballRadius: width, leafDirections: [] };

  // parents come before their children, so one pass finds everything the segment carries
  const isCarried: boolean[] = [];
  const indexOf: number[] = [];
  const kept: PlantNode[] = [];
  const carried: PlantNode[] = [foot];
  nodes.forEach((node, index) => {
    const isOff = index === at || (node.parent >= 0 && isCarried[node.parent]!);
    isCarried[index] = isOff;
    const part = isOff ? carried : kept;
    const parent = index === at ? 0 : node.parent < 0 ? -1 : indexOf[node.parent]!;
    indexOf[index] = part.push({ ...node, parent }) - 1;
  });

  const partOf = (isOff: boolean, partNodes: PlantNode[]): GrownPlant => {
    const on = <T extends { node: number }>(things: readonly T[]): T[] =>
      things.filter(({ node }) => isCarried[node] === isOff).map((thing) => ({ ...thing, node: indexOf[thing.node]! }));
    return { nodes: partNodes, leaves: on(leaves), organs: on(organs) };
  };
  return { stump: partOf(false, kept), piece: partOf(true, carried) };
}
