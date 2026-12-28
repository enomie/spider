import { MathUtils, Quaternion, Vector3 } from 'three';
import type { CrownShape, LeafArrangement, PlantDefinition } from './plant-definition';
import { createRandom } from './random';

export interface PlantNode {
  /** index of the node below; -1 at the root */
  parent: number;
  position: Vector3;
  /** stem radius at this node */
  radius: number;
  /** radius where the segment from the parent starts */
  baseRadius: number;
  ballRadius: number;
  /** 0 green, 1 woody */
  wood: number;
  /** size of the plant it belongs to */
  scale: number;
  /** zero for the stem, one for its branches, and so on */
  order: number;
  /** where the leaves of this node will point */
  leafDirections: Vector3[];
  /** shots the segment below has taken */
  hits?: number;
  /** the shoot was broken off here */
  isCut?: boolean;
}

/** where the host puts the plant */
export interface PlantMount {
  point: Vector3;
  up: Vector3;
  /** size of the whole plant, one if left out */
  scale?: number;
}

const UP = new Vector3(0, 1, 0);
const MAX_NODES = 6000;
const PIPE_EXPONENT = 2.2;
const MAX_KINK = 1.0;
/** share of the kink the stem takes, so a gnarled plant still stands up */
const STEM_KINK = 0.6;
const STEM_PULL = 0.4;
const BRANCH_PULL = 0.3;
/** span of thickness over which green turns to wood */
const WOOD_BLEND = 0.25;
/** share of its swelling a woody ball keeps */
const WOOD_KNOT = 0.35;
/** how much gnarl swells the balls */
const GNARL_KNOT = 0.25;
/** share of the longest limb by the height within the crown, 0 at its start and 1 at the top */
const CROWN_PROFILE: Record<Exclude<CrownShape, 'free'>, (height: number) => number> = {
  cone: (height) => 1 - 0.92 * height,
  round: (height) => Math.sin(Math.PI * (0.15 + 0.75 * height)),
  umbrella: (height) => 0.25 + 0.75 * height ** 1.5,
};
/** growth direction of the shoots below the directed order */
const RISING = 0.45;
const ORDER_LENGTH = 0.85;
/** how far a fully irregular limb strays: turn around the stem in radians, length and angle as shares, gaps as chance */
const STRAY = { turn: 2.4, length: 1.2, angle: 0.6, gap: 0.2 };
/** turn around the stem from one node to the next */
const ARRANGEMENT_TURN: Record<LeafArrangement, number> = {
  alternate: Math.PI,
  opposite: Math.PI / 2,
  spiral: MathUtils.degToRad(137.5),
};

interface Axis {
  start: number;
  direction: Vector3;
  side: Vector3;
  order: number;
  segments: number;
  seed: number;
}

/** grows the whole plant; the same definition and seed always give the same result */
export function growPlant(definition: PlantDefinition, seed: number, mount?: PlantMount): PlantNode[] {
  const { settings, shape } = definition;
  const nodes: PlantNode[] = [createNode(-1, new Vector3(), 0)];
  const segments = Math.round(MathUtils.lerp(shape.minSegments, shape.maxSegments, settings.height));
  // breadth first, so the node limit cuts the finest branches and never the stem
  const axes: Axis[] = [{ start: 0, direction: UP.clone(), side: new Vector3(1, 0, 0), order: 0, segments, seed }];
  for (let index = 0; index < axes.length; index++) growAxis(axes[index]!, definition, nodes, axes);
  applyThickness(nodes, definition);
  if (mount) placeOnMount(nodes, mount);
  return nodes;
}

function createNode(parent: number, position: Vector3, order: number): PlantNode {
  return { parent, position, radius: 0, baseRadius: 0, ballRadius: 0, wood: 0, scale: 1, order, leafDirections: [] };
}

function growAxis(axis: Axis, { settings, shape }: PlantDefinition, nodes: PlantNode[], axes: Axis[]): void {
  const random = createRandom(axis.seed);
  const direction = axis.direction.clone();
  const side = axis.side.clone();
  const phase = axis.order === 0 ? random() * Math.PI * 2 : 0;
  const length = shape.segmentLength * MathUtils.lerp(0.7, 1.2, settings.height) * ORDER_LENGTH ** axis.order;
  let current = axis.start;

  const addBranch = (from: number, stem: Vector3, outward: Vector3, remaining: number, step: number): void => {
    // every bud draws the same numbers whatever the settings, so a slider does not reshuffle the plant
    const sprout = random();
    const angleJitter = random();
    const childSeed = Math.floor(random() * 4294967296);
    if (remaining < 1 || axis.order >= shape.maxOrder || sprout >= settings.branching) return;

    // numbers of its own, so plants without irregularity stay as they are
    const wild = createRandom(childSeed ^ 0x51a7);
    const irregularity = shape.irregularity ?? 0;
    const stray = () => (wild() - 0.5) * irregularity;
    if (wild() < STRAY.gap * irregularity) return;
    const turned = outward.clone().applyAxisAngle(stem, stray() * STRAY.turn);
    const stretch = 1 + stray() * STRAY.length;
    const angle = MathUtils.degToRad(settings.branchAngle * (0.85 + 0.3 * angleJitter) * (1 + stray() * STRAY.angle));
    const branchDirection = stem.clone().multiplyScalar(Math.cos(angle)).addScaledVector(turned, Math.sin(angle));
    axes.push({
      start: from,
      direction: branchDirection.normalize(),
      side: stem.clone(),
      order: axis.order + 1,
      segments: Math.max(1, Math.round(branchSegments(axis, remaining, step, { settings, shape }) * stretch)),
      seed: childSeed,
    });
  };

  if (axis.order === 0) {
    for (let bud = 0; bud < shape.basalBuds; bud++) {
      const outward = side.clone().applyAxisAngle(direction, phase + Math.PI / 2 + bud * Math.PI);
      addBranch(current, direction, outward, axis.segments - 1, 0);
    }
  }

  for (let step = 0; step < axis.segments && nodes.length < MAX_NODES; step++) {
    if (step > 0 || axis.order === 0) steer(direction, axis.order, axis.order < shape.directedOrder ? RISING : settings.growthDirection);
    const maxKink = MAX_KINK * (axis.order === 0 ? STEM_KINK : 1);
    kink(direction, settings.gnarl * maxKink * (0.4 + 0.6 * random()), random() * Math.PI * 2);

    const stretch = 0.85 + 0.3 * random();
    const position = nodes[current]!.position.clone().addScaledVector(direction, length * stretch);
    const floor = shape.tipRadius * 4;
    // a hanging shoot ends above the ground instead of creeping along it
    if (position.y < floor && axis.order >= shape.directedOrder && settings.growthDirection < 0) break;
    position.y = Math.max(position.y, floor);
    current = nodes.push(createNode(current, position, axis.order)) - 1;

    side.addScaledVector(direction, -side.dot(direction));
    if (side.lengthSq() < 1e-8) side.set(0, 0, 1).addScaledVector(direction, -direction.z);
    side.normalize();

    const remaining = axis.segments - step - 1;
    const turn = phase + step * ARRANGEMENT_TURN[settings.arrangement];
    const budCount = settings.arrangement === 'opposite' ? 2 : 1;
    for (let bud = 0; bud < budCount; bud++) {
      const outward = side.clone().applyAxisAngle(direction, turn + bud * Math.PI);
      nodes[current]!.leafDirections.push(outward);
      const isBare = axis.order === 0 && step < Math.floor(axis.segments * settings.crownStart);
      addBranch(current, direction.clone(), outward, isBare ? 0 : remaining, step);
    }
  }
}

function branchSegments(axis: Axis, remaining: number, step: number, { settings, shape }: PlantDefinition): number {
  const least = axis.order + 1 >= shape.directedOrder ? shape.directedSegments : 1;
  if (axis.order > 0 || settings.crownShape === 'free') {
    return Math.max(least, Math.floor(remaining * shape.branchLength));
  }
  const first = axis.segments * settings.crownStart;
  const height = MathUtils.clamp((step - first) / Math.max(1, axis.segments - 1 - first), 0, 1);
  return Math.max(1, Math.round(axis.segments * shape.branchLength * CROWN_PROFILE[settings.crownShape](height)));
}

/** turns a shoot toward where it wants to grow */
function steer(direction: Vector3, order: number, growthDirection: number): void {
  if (order === 0) {
    direction.lerp(UP, STEM_PULL).normalize();
    return;
  }
  const outward = new Vector3(direction.x, 0, direction.z);
  if (outward.lengthSq() > 1e-8) outward.normalize();
  const vertical = new Vector3(0, Math.sign(growthDirection), 0);
  const target = outward.lerp(vertical, Math.abs(growthDirection)).normalize();
  direction.lerp(target, BRANCH_PULL).normalize();
}

function kink(direction: Vector3, angle: number, around: number): void {
  const axis = new Vector3(1, 0, 0);
  if (Math.abs(direction.x) > 0.9) axis.set(0, 0, 1);
  axis.cross(direction).normalize().applyAxisAngle(direction, around);
  direction.applyAxisAngle(axis, angle).normalize();
}

/** pipe model: a cross-section carries everything above it */
function applyThickness(nodes: PlantNode[], { settings, shape }: PlantDefinition): void {
  const tip = shape.tipRadius * settings.thickness;
  const ownShare = tip ** PIPE_EXPONENT;
  const sums = nodes.map(() => ownShare);
  for (let index = nodes.length - 1; index >= 0; index--) {
    const node = nodes[index]!;
    node.radius = sums[index]! ** (1 / PIPE_EXPONENT);
    if (node.parent >= 0) sums[node.parent]! += sums[index]!;
  }
  // gnarl only thickens knots that already stand out
  const knot = 1 + (settings.ballSize - 1) * (1 + GNARL_KNOT * settings.gnarl);
  // the stem only, fading out toward its top
  const foot = nodes[0]!.radius;
  for (const node of nodes) {
    if (node.order > 0) continue;
    const share = Math.sqrt(Math.max(0, node.radius - tip) / (foot - tip || 1));
    node.radius *= 1 + ((shape.stemGirth ?? 1) - 1) * share;
  }
  for (const node of nodes) {
    const parent = node.parent < 0 ? null : nodes[node.parent]!;
    const carried = (node.radius ** PIPE_EXPONENT + ownShare) ** (1 / PIPE_EXPONENT);
    node.baseRadius = parent ? Math.min(parent.radius, carried) : node.radius;
    const thickness = Math.sqrt(Math.max(0, node.radius - tip) / (nodes[0]!.radius - tip || 1));
    node.wood = MathUtils.clamp((thickness - (1 - settings.lignification)) / WOOD_BLEND, 0, 1);
    node.ballRadius = node.radius * MathUtils.lerp(knot, 1 + (knot - 1) * WOOD_KNOT, node.wood);
  }
}

function placeOnMount(nodes: PlantNode[], { point, up, scale = 1 }: PlantMount): void {
  const rotation = new Quaternion().setFromUnitVectors(UP, up.clone().normalize());
  for (const node of nodes) {
    node.position.multiplyScalar(scale).applyQuaternion(rotation).add(point);
    node.radius *= scale;
    node.baseRadius *= scale;
    node.ballRadius *= scale;
    node.scale = scale;
    for (const leaf of node.leafDirections) leaf.applyQuaternion(rotation);
  }
}
