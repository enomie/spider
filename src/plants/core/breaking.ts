import { Line3, Ray, Vector3 } from 'three';
import type { PlantNode } from './grow';
import { organCenter, type PlantOrgan } from './organs';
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

/** Hits on the segment below `at`, one if not said. Returns the plant with them counted, and whether that was too many. */
export function damagePlant(plant: GrownPlant, at: number, count = 1): { plant: GrownPlant; isBroken: boolean } {
  const hit = plant.nodes.at(at);
  if (!hit || at < 0 || hit.parent < 0) return { plant, isBroken: false };
  const hits = (hit.hits ?? 0) + count;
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
    const reach = baseRadius + (radius - baseRadius) * share + margin;
    if (miss > reach) continue;
    // back from the closest pass to where the shot enters the wood
    const distance = Math.max(0, onRay.distanceTo(origin) - Math.sqrt(reach * reach - miss * miss));
    if (!nearest || distance < nearest.distance) nearest = { node, distance, point: ray.at(distance, new Vector3()) };
  }
  return nearest;
}

export interface BreakOptions {
  isShattered?: boolean;
}

/**
 * Breaks a plant at the segment below `at`: that segment and all it carries become the broken piece, which starts with a
 * node of its own at the break. With `isShattered` the segment itself is gone and the piece starts at its upper end.
 * Both parts are plants; the given one stays unchanged. Null if there is no segment.
 */
export function breakPlant(
  { nodes, leaves, organs = [] }: GrownPlant, at: number, { isShattered = false }: BreakOptions = {},
): { stump: GrownPlant; piece: GrownPlant } | null {
  const broken = nodes.at(at);
  if (!broken || at < 0 || broken.parent < 0) return null;
  const width = broken.baseRadius;
  const end = isShattered ? broken : nodes[broken.parent]!;
  const radius = isShattered ? broken.radius : width;
  const foot: PlantNode = {
    ...end, parent: -1, radius, baseRadius: radius, ballRadius: radius, leafDirections: [], isCut: isShattered || undefined,
  };

  // parents come before their children, so one pass finds everything the segment carries
  const isCarried: boolean[] = [];
  const indexOf: number[] = [];
  const kept: PlantNode[] = [];
  // a shattered segment leaves only its upper end, which is the foot of the piece
  const carried: PlantNode[] = isShattered ? [] : [foot];
  nodes.forEach((node, index) => {
    const isOff = index === at || (node.parent >= 0 && isCarried[node.parent]!);
    isCarried[index] = isOff;
    const part = isOff ? carried : kept;
    const parent = index === at ? 0 : node.parent < 0 ? -1 : indexOf[node.parent]!;
    indexOf[index] = part.push(isShattered && index === at ? foot : { ...node, parent }) - 1;
  });

  // the shoot went on here: the stump keeps the width it was broken at
  if (broken.order === nodes[broken.parent]!.order) {
    const end = indexOf[broken.parent]!;
    kept[end] = { ...kept[end]!, isCut: true };
  }

  const partOf = (isOff: boolean, partNodes: PlantNode[]): GrownPlant => {
    const on = <T extends { node: number }>(things: readonly T[]): T[] =>
      things.filter(({ node }) => isCarried[node] === isOff).map((thing) => ({ ...thing, node: indexOf[thing.node]! }));
    return { nodes: partNodes, leaves: on(leaves), organs: on(organs) };
  };
  return { stump: partOf(false, kept), piece: partOf(true, carried) };
}

/** one place a blast broke a plant at */
export interface PlantBreak {
  /** what came off */
  piece: GrownPlant;
  /** the node it broke off from, and the first node that left with it, as they were in the plant */
  from: PlantNode;
  node: PlantNode;
}

/**
 * A blast counts `hits` on every place where the plant enters its reach, lowest first; what gives way comes off with
 * all it carries. Without anything in reach the given plant comes back.
 */
export function blastPlant(
  plant: GrownPlant, point: Vector3, radius: number, hits: number, options: BreakOptions = {},
): { stump: GrownPlant; breaks: PlantBreak[] } {
  const onSegment = new Vector3();
  const line = new Line3();
  const isReached = (nodes: readonly PlantNode[], at: number): boolean => {
    const { position, parent, baseRadius } = nodes[at]!;
    if (parent < 0) return false;
    line.set(nodes[parent]!.position, position).closestPointToPoint(point, true, onSegment);
    return onSegment.distanceTo(point) <= radius + baseRadius;
  };
  const entries = plant.nodes.flatMap((node, at) => {
    const isEntry = isReached(plant.nodes, at) && !isReached(plant.nodes, node.parent);
    return isEntry ? [node.position] : [];
  });

  let stump = plant;
  const breaks: PlantBreak[] = [];
  // positions are kept through breaking, so they find a node again
  for (const position of entries) {
    const at = stump.nodes.findIndex((node) => node.position === position);
    if (at < 0) continue;
    const damaged = damagePlant(stump, at, hits);
    stump = damaged.plant;
    if (!damaged.isBroken) continue;
    const node = stump.nodes[at]!;
    const from = stump.nodes[node.parent]!;
    const parts = breakPlant(stump, at, options)!;
    stump = parts.stump;
    breaks.push({ piece: parts.piece, from, node });
  }
  return { stump, breaks };
}

export interface OrganHit {
  organ: PlantOrgan;
  /** along the shot */
  distance: number;
  point: Vector3;
}

/** The first round fruit a shot meets, or null: a ball around its fixing point. `margin` widens it. */
export function hitOrgan(organs: readonly PlantOrgan[], origin: Vector3, direction: Vector3, margin = 0): OrganHit | null {
  const ray = new Ray(origin, direction.clone().normalize());
  let nearest: OrganHit | null = null;
  for (const organ of organs) {
    const reach = organ.size / 2 + margin;
    const center = organCenter(organ);
    const miss = ray.distanceSqToPoint(center);
    if (miss > reach * reach) continue;
    const along = center.clone().sub(origin).dot(ray.direction);
    if (along < -reach) continue;
    const distance = Math.max(0, along - Math.sqrt(reach * reach - miss));
    if (!nearest || distance < nearest.distance) nearest = { organ, distance, point: ray.at(distance, new Vector3()) };
  }
  return nearest;
}

/** The organs a blast of `radius` around `point` touches. */
export function organsWithin(organs: readonly PlantOrgan[], point: Vector3, radius: number): PlantOrgan[] {
  return organs.filter((organ) => organCenter(organ).distanceTo(point) <= radius + organ.size / 2);
}

/** The plant without these organs; the given one stays unchanged. */
export function removeOrgans(plant: GrownPlant, gone: readonly PlantOrgan[]): GrownPlant {
  return { ...plant, organs: (plant.organs ?? []).filter((organ) => !gone.includes(organ)) };
}
