import {
  Color, CylinderGeometry, DoubleSide, Group, InstancedInterleavedBuffer, InstancedMesh,
  InterleavedBufferAttribute, Matrix4, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, Quaternion, SphereGeometry, Vector3,
  type BufferGeometry, type Material,
} from 'three/webgpu';
import {
  cameraWorldMatrix, diffuseColor, normalView, normalWorld, positionViewDirection, positionWorld, sin, time, uniform, vec3,
} from 'three/tsl';
import type { BarkKind, LeafShape, PlantLeaf, PlantNode, PlantOrgan } from '../core';
import { BARKS, createPlantMaterial } from './bark';
import { ditherMask } from './fade';
import { createLeafGeometry } from './leaf-geometry';
import { createOrganGeometry, ORGAN_AXIS } from './organ-geometry';
import { seeThrough } from './translucent-volume';

const STEM_COLOR = new Color(0x3f7d2c);
const YOUNG_COLOR = new Color(0x7fb841);
/** how much darker a ball is than the segments */
const BALL_SHADE = 0.85;
const SIDES = 8;
/**
 * three writes the length of a matrix set that fits a uniform buffer into the shader, so every new field would compile
 * new shaders and stall the frame. One instance more than that buffer holds keeps the matrices in a vertex buffer.
 */
const MIN_CAPACITY = 65536 / 64 + 1;
const UP = new Vector3(0, 1, 0);
/** bark ridges around a stem per unit of its radius, their fewest and most */
const RIDGES_PER_RADIUS = 45;
const MIN_RIDGES = 2.5;
const MAX_RIDGES = 9;
/** without balls, the end of a shoot narrows to this share of its radius */
const TIP_SHARE = 0.15;

export interface Foliage {
  leaves: readonly PlantLeaf[];
  shape: LeafShape;
  droop: number;
}

/** one grown plant; its nodes already stand where the host mounted it */
export interface FieldPlant {
  nodes: readonly PlantNode[];
  foliage?: Foliage;
  /** blossoms and fruits */
  organs?: readonly PlantOrgan[];
  bark?: BarkKind;
  /** without joint balls: one at the foot all the same, as large as this share of the joint ball there */
  footBall?: number;
}

/** dissolves a whole field; see `ditherMask` for the values */
export function setFade({ object }: PlantMesh, value: number): void {
  for (const child of object.children) child.userData.fade = value;
}

export interface PlantMesh {
  object: Group;
  /** takes one plant, by its place in the list, out of the drawing; the others stay */
  hide: (plant: number) => void;
  /** takes one blossom or fruit of a plant out of the drawing; costs no draw call */
  hideOrgan: (plant: number, organ: PlantOrgan) => void;
  dispose: () => void;
}

/** how much of what lies behind a fruit is hidden */
const FRUIT_OPACITY = 0.8;

/** fruits that shine from within, in slow waves that run through a plant */
function createGlowMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.4, vertexColors: true, transparent: true, opacity: FRUIT_OPACITY });
  const wave = sin(time.mul(1.6).add(positionWorld.y.mul(0.5)).add(positionWorld.x.mul(0.3))).mul(0.5).add(0.5);
  // brightest where the eye looks straight into the fruit
  const core = normalView.dot(positionViewDirection).abs();
  material.emissiveNode = diffuseColor.rgb.mul(wave.mul(0.9).add(0.25)).mul(core.mul(0.7).add(0.3));
  return material;
}

const organMaterial = (shape: PlantOrgan['shape']): Material =>
  shape === 'orb' || shape === 'squat' ? materials().orb : shape === 'spike' || shape === 'pods' ? materials().glow : materials().organs;

const ORB_COLORS = { lobes: 0xa8956a, gut: 0x857250 };

/** a glossy ball one can look into, like the body of a harvestman, lit in the same slow waves */
function createOrbMaterial(): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({
    roughness: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.1, transparent: true, opacity: FRUIT_OPACITY,
  });
  // a ball looks the same however it is turned, so its normal and the view ray of the world do for its own space
  const { clear, innards } = seeThrough({
    surface: normalWorld, ray: positionViewDirection.negate().transformDirection(cameraWorldMatrix), isBody: true,
    lobeColor: uniform(new Color(ORB_COLORS.lobes)), gutColor: uniform(new Color(ORB_COLORS.gut)),
  });
  material.colorNode = vec3(1).mul(clear).add(innards);
  const wave = sin(time.mul(1.6).add(positionWorld.y.mul(0.5))).mul(0.5).add(0.5);
  const rim = normalView.dot(positionViewDirection).abs().oneMinus().pow(3);
  // in the fruit's own color
  material.emissiveNode = diffuseColor.rgb.mul(clear.mul(wave.mul(0.4).add(0.3)).add(rim.mul(0.3)));
  return material;
}

const createMaterials = () => {
  const all = {
    balls: createPlantMaterial(),
    segments: createPlantMaterial({ isJointed: true }),
    leaves: new MeshStandardNodeMaterial({ roughness: 0.6, vertexColors: true, side: DoubleSide }),
    organs: new MeshStandardNodeMaterial({ roughness: 0.7, vertexColors: true, side: DoubleSide }),
    glow: createGlowMaterial(),
    orb: createOrbMaterial(),
  };
  // read per object, so fields can dissolve one by one although they share the materials
  const fade = uniform(1).onObjectUpdate(({ object }) => (object?.userData.fade as number | undefined) ?? 1);
  for (const material of Object.values(all)) material.maskNode = ditherMask(fade);
  return all;
};
let shared: ReturnType<typeof createMaterials> | null = null;
/** all fields share their materials, so a new field compiles no new shader */
const materials = () => (shared ??= createMaterials());

/** what the stems of all fields are drawn with, for a host that gives its wood a look of its own */
export function stemMaterials(): MeshStandardNodeMaterial[] {
  const { balls, segments } = materials();
  return [balls, segments];
}

/**
 * Any number of plants in shared instances: one draw call for all balls, one for all segments, one for the leaves
 * of each leaf shape and droop and one for each shape of blossom or fruit.
 */
export function createPlantField(plants: readonly FieldPlant[], options: FieldOptions = {}): PlantMesh {
  const steps = plantFieldSteps(plants, options);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export interface FieldOptions {
  hasBalls?: boolean;
  sides?: number;
}

/** nodes and leaves written between two pauses */
const NODES_PER_STEP = 300;
const LEAVES_PER_STEP = 600;

/** `createPlantField` in pieces, for a host that builds while it keeps drawing; the last step returns the field. */
export function* plantFieldSteps(
  plants: readonly FieldPlant[],
  { hasBalls = true, sides = SIDES }: FieldOptions = {},
): Generator<void, PlantMesh> {
  const object = new Group();
  const resources: { dispose: () => void }[] = [];
  const instances = (geometry: BufferGeometry, material: Material, count: number): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, Math.max(count, MIN_CAPACITY));
    mesh.count = count;
    mesh.castShadow = mesh.receiveShadow = true;
    object.add(mesh);
    resources.push(mesh, geometry);
    return mesh;
  };

  const nodeCount = plants.reduce((sum, plant) => sum + plant.nodes.length, 0);
  const segmentCount = plants.reduce((sum, plant) => sum + Math.max(0, plant.nodes.length - 1), 0);

  // the corners of the stem rings, and always a ring of them around the middle
  const sphere = new SphereGeometry(1, sides, sides + (sides % 2)).rotateY(Math.PI / 2);
  sphere.deleteAttribute('uv');
  const footed = hasBalls ? [] : plants.filter((plant) => plant.footBall);
  const ballCount = hasBalls ? nodeCount : footed.length;

  // one interleaved buffer each: WebGPU allows only a few vertex buffers
  const ballData = instanceData(sphere, ballCount, { tint: 4, along: 3, barkDark: 4, barkLight: 3 });
  const balls = ballCount > 0 ? instances(sphere, materials().balls, ballCount) : null;

  // a unit cylinder standing on its base; the shader stretches it from one ring to the next
  const cylinder = new CylinderGeometry(1, 1, 1, sides, 1, true).translate(0, 0.5, 0);
  cylinder.deleteAttribute('uv');
  const segmentData = instanceData(cylinder, segmentCount, {
    tint: 4, along: 3, barkDark: 4, barkLight: 3, segmentStart: 4,
    segmentAxis: 4, joint0: 4, joint1: 4,
  });
  const segments = instances(cylinder, materials().segments, segmentCount);

  const matrix = new Matrix4();
  const turn = new Quaternion();
  const scale = new Vector3();
  const ridges = (radius: number) => Math.min(MAX_RIDGES, Math.max(MIN_RIDGES, radius * RIDGES_PER_RADIUS));
  let ball = 0;
  let segment = 0;
  // reused for every node
  const color = new Color();
  const way = new Vector3();
  const direction = new Vector3();
  const start = new Vector3();
  for (const { nodes, bark = 'brown', footBall } of plants) {
    const { dark, light, marks, stem = STEM_COLOR, young = YOUNG_COLOR } = BARKS[bark];
    const barkData = [dark.r, dark.g, dark.b, marks, light.r, light.g, light.b];
    const thickest = nodes[0]?.radius ?? 1;
    const thinnest = nodes.reduce((least, node) => Math.min(least, node.radius), thickest);
    const { turns, isContinued } = jointsOf(nodes);
    for (const [index, node] of nodes.entries()) {
      if (ball > 0 && ball % NODES_PER_STEP === 0) yield;
      color.copy(young).lerp(stem, Math.sqrt((node.radius - thinnest) / (thickest - thinnest || 1)));
      if (balls && (hasBalls || (index === 0 && footBall))) {
        // flush with the ring the stem ends in, unless the ball is asked to stand out as a knot
        const size = hasBalls ? Math.max(node.radius, node.ballRadius) : node.ballRadius * footBall!;
        balls.setMatrixAt(ball, matrix.compose(node.position, turns[index]!, scale.setScalar(size)));
        const shade = size > node.radius ? BALL_SHADE : 1;
        ballData(ball++, [color.r * shade, color.g * shade, color.b * shade, node.wood,
          ridges((node.baseRadius || node.radius) / node.scale), node.position.y / node.scale, size / node.scale, ...barkData]);
      }

      if (node.parent < 0) continue;
      way.subVectors(node.position, nodes[node.parent]!.position);
      direction.copy(way).normalize();
      start.copy(nodes[node.parent]!.position);
      const length = way.length();
      turn.setFromUnitVectors(UP, direction);
      matrix.compose(start, turn, scale.set(node.baseRadius, length, node.baseRadius));
      segments.setMatrixAt(segment, matrix);
      // the bark pattern grows with the plant, so a large one is not covered in grain too fine to see
      const values = [color.r, color.g, color.b, node.wood, ridges(node.baseRadius / node.scale), start.y / node.scale,
        length / node.scale, ...barkData];
      // a shoot goes on with the ring its parent ends in; a branch starts anew inside the stem
      const goesOn = node.parent > 0 && nodes[node.parent]!.order === node.order;
      const below = goesOn ? nodes[node.parent]!.radius : node.baseRadius;
      // a ball or a broken end closes a shoot as it is; without either it runs to a point
      const top = hasBalls || isContinued.has(index) || node.isCut ? node.radius : node.radius * TIP_SHARE;
      const first = goesOn ? turns[node.parent]! : turns[index]!;
      segmentData(segment++, [...values, start.x, start.y, start.z, below, way.x, way.y, way.z, top,
        ...first.toArray(), ...turns[index]!.toArray()]);
    }
  }

  /** where each plant's leaves, blossoms and fruits sit */
  const loose: { mesh: InstancedMesh; ranges: Map<FieldPlant, { first: number; count: number }> }[] = [];

  for (const group of groupFoliage(plants)) {
    const mesh = instances(createLeafGeometry(group.shape, group.droop), materials().leaves, group.leaves.length);
    loose.push({ mesh, ranges: rangesOf(plants, ({ foliage }) => (foliage && `${foliage.shape}:${foliage.droop}` === group.key ? foliage.leaves.length : 0)) });
    for (let first = 0; first < group.leaves.length; first += LEAVES_PER_STEP) {
      yield;
      fillLeaves(mesh, group.leaves, first, Math.min(group.leaves.length, first + LEAVES_PER_STEP));
    }
  }

  /** the instance of every blossom and fruit */
  const organSpots = new Map<PlantOrgan, { mesh: InstancedMesh; index: number }>();
  for (const [shape, organs] of groupOrgans(plants)) {
    const mesh = instances(createOrganGeometry(shape), organMaterial(shape), organs.length);
    // too small for their shadows to be worth a second draw
    mesh.castShadow = false;
    mesh.userData.isShadowless = true;
    organs.forEach((organ, index) => organSpots.set(organ, { mesh, index }));
    loose.push({ mesh, ranges: rangesOf(plants, (plant) => plant.organs?.filter((organ) => organ.shape === shape).length ?? 0) });
    for (let first = 0; first < organs.length; first += LEAVES_PER_STEP) {
      yield;
      fillOrgans(mesh, organs, first, Math.min(organs.length, first + LEAVES_PER_STEP));
    }
  }

  /** instances `first` up to `first + count` of a mesh shrink to nothing */
  const vanish = (mesh: InstancedMesh, first: number, count: number): void => {
    const nothing = new Matrix4().makeScale(0, 0, 0);
    for (let index = first; index < first + count; index++) mesh.setMatrixAt(index, nothing);
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    object,
    hide: (index) => {
      const plant = plants.at(index);
      if (!plant || index < 0) return;
      const before = plants.slice(0, index);
      const nodes = before.reduce((sum, { nodes }) => sum + nodes.length, 0);
      if (balls && hasBalls) vanish(balls, nodes, plant.nodes.length);
      else if (balls && plant.footBall) vanish(balls, footed.indexOf(plant), 1);
      const first = before.reduce((sum, { nodes }) => sum + Math.max(0, nodes.length - 1), 0);
      const count = Math.max(0, plant.nodes.length - 1);
      vanish(segments, first, count);
      // the shader places segments between rings of their own, which have to vanish with them
      const from = cylinder.getAttribute('segmentStart');
      const axis = cylinder.getAttribute('segmentAxis');
      for (let i = first; i < first + count; i++) {
        // the radius of a ring is in `w`
        from.setXYZW(i, 0, 0, 0, 0);
        axis.setXYZW(i, 0, 0, 0, 0);
      }
      (from as InterleavedBufferAttribute).data.needsUpdate = true;
      for (const { mesh, ranges } of loose) {
        const range = ranges.get(plant);
        if (range) vanish(mesh, range.first, range.count);
      }
    },
    hideOrgan: (index, organ) => {
      const spot = organSpots.get(organ);
      if (spot && plants[index]?.organs?.includes(organ)) vanish(spot.mesh, spot.index, 1);
    },
    dispose: () => {
      object.removeFromParent();
      for (const resource of resources) resource.dispose();
    },
  };
}

/**
 * The turn of the ring at every node, and which nodes their shoot goes on from. Each ring is turned on from the one
 * below by the shortest way, so no segment is twisted.
 */
function jointsOf(nodes: readonly PlantNode[]) {
  const turns = [new Quaternion()];
  const directions = [UP];
  const isContinued = new Set<number>();
  for (let index = 1; index < nodes.length; index++) {
    const { parent, position, order } = nodes[index]!;
    const direction = position.clone().sub(nodes[parent]!.position).normalize();
    directions.push(direction);
    turns.push(new Quaternion().setFromUnitVectors(directions[parent]!, direction).multiply(turns[parent]!));
    if (nodes[parent]!.order === order) isContinued.add(parent);
  }
  return { turns, isContinued };
}

/** adds named per-instance attributes of the given sizes to a geometry; returns the writer for one instance */
function instanceData(geometry: BufferGeometry, count: number, sizes: Record<string, number>) {
  const stride = Object.values(sizes).reduce((sum, size) => sum + size, 0);
  const buffer = new InstancedInterleavedBuffer(new Float32Array(stride * count), stride);
  let offset = 0;
  for (const [name, size] of Object.entries(sizes)) {
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
    offset += size;
  }
  return (index: number, values: number[]) => buffer.array.set(values, index * stride);
}

/** the run of instances each plant takes in a mesh filled plant by plant */
function rangesOf(plants: readonly FieldPlant[], countOf: (plant: FieldPlant) => number) {
  let first = 0;
  return new Map(
    plants.map((plant) => {
      const range = { first, count: countOf(plant) };
      first += range.count;
      return [plant, range];
    }),
  );
}

/** leaves that can share one geometry */
function groupFoliage(plants: readonly FieldPlant[]): (Foliage & { key: string })[] {
  const groups = new Map<string, Foliage & { key: string; leaves: PlantLeaf[] }>();
  for (const { foliage } of plants) {
    if (!foliage || foliage.leaves.length === 0) continue;
    const key = `${foliage.shape}:${foliage.droop}`;
    const group = groups.get(key) ?? { key, shape: foliage.shape, droop: foliage.droop, leaves: [] };
    for (const leaf of foliage.leaves) group.leaves.push(leaf);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function groupOrgans(plants: readonly FieldPlant[]): Map<PlantOrgan['shape'], PlantOrgan[]> {
  const groups = new Map<PlantOrgan['shape'], PlantOrgan[]>();
  for (const { organs = [] } of plants) {
    for (const organ of organs) {
      const group = groups.get(organ.shape);
      if (group) group.push(organ);
      else groups.set(organ.shape, [organ]);
    }
  }
  return groups;
}

function fillOrgans(mesh: InstancedMesh, organs: readonly PlantOrgan[], first: number, end: number): void {
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const roll = new Quaternion();
  const size = new Vector3();
  const color = new Color();
  for (let index = first; index < end; index++) {
    const organ = organs[index]!;
    turn.setFromUnitVectors(ORGAN_AXIS, organ.direction).multiply(roll.setFromAxisAngle(ORGAN_AXIS, organ.roll));
    mesh.setMatrixAt(index, matrix.compose(organ.position, turn, size.setScalar(organ.size)));
    mesh.setColorAt(index, color.set(organ.color).multiplyScalar(0.85 + 0.3 * organ.tint));
  }
}

function fillLeaves(mesh: InstancedMesh, leaves: readonly PlantLeaf[], first: number, end: number): void {
  const basis = new Matrix4();
  const tint = new Color();
  const up = new Vector3();
  const across = new Vector3();
  const size = new Vector3();
  for (let index = first; index < end; index++) {
    const leaf = leaves[index]!;
    // upper side toward the sky, so the droop pulls toward the ground on every stem
    const forward = leaf.direction;
    up.copy(UP).addScaledVector(forward, -forward.y);
    if (up.lengthSq() < 1e-6) up.copy(leaf.along).addScaledVector(forward, -forward.dot(leaf.along));
    up.normalize();
    if (leaf.roll) up.applyAxisAngle(forward, leaf.roll);
    basis.makeBasis(across.crossVectors(up, forward), up, forward);
    basis.scale(size.setScalar(leaf.size)).setPosition(leaf.position);
    mesh.setMatrixAt(index, basis);
    mesh.setColorAt(index, tint.setScalar(0.85 + 0.3 * leaf.tint));
  }
}
