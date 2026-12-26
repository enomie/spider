import {
  Color, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshDepthMaterial,
  MeshStandardMaterial, Quaternion, RGBADepthPacking, SphereGeometry, Vector3,
  type BufferGeometry, type Material,
} from 'three';
import type { LeafShape, PlantLeaf, PlantNode } from '../core';
import { withPlantShader } from './bark';
import { createLeafGeometry } from './leaf-geometry';

const STEM_COLOR = new Color(0x3f7d2c);
const YOUNG_COLOR = new Color(0x7fb841);
/** how much darker a ball is than the segments */
const BALL_SHADE = 0.85;
const SIDES = 8;
const UP = new Vector3(0, 1, 0);

export interface Foliage {
  leaves: readonly PlantLeaf[];
  shape: LeafShape;
  droop: number;
}

/** one grown plant; its nodes already stand where the host mounted it */
export interface FieldPlant {
  nodes: readonly PlantNode[];
  foliage?: Foliage;
}

export interface PlantMesh {
  object: Group;
  dispose: () => void;
}

/**
 * Any number of plants in shared instances: one draw call for all balls, one for all segments and one for the leaves
 * of each leaf shape and droop.
 */
export function createPlantField(plants: readonly FieldPlant[]): PlantMesh {
  const object = new Group();
  const resources: { dispose: () => void }[] = [];
  const instances = (geometry: BufferGeometry, material: Material, count: number): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.castShadow = mesh.receiveShadow = true;
    object.add(mesh);
    resources.push(mesh, geometry, material);
    return mesh;
  };

  const material = (): MeshStandardMaterial => new MeshStandardMaterial({ roughness: 0.7 });
  const nodeCount = plants.reduce((sum, plant) => sum + plant.nodes.length, 0);
  const segmentCount = plants.reduce((sum, plant) => sum + Math.max(0, plant.nodes.length - 1), 0);

  const sphere = new SphereGeometry(1, SIDES + 2, SIDES);
  const ballWood = new Float32Array(nodeCount);
  sphere.setAttribute('wood', new InstancedBufferAttribute(ballWood, 1));
  const balls = instances(sphere, withPlantShader(material(), { hasBark: true }), nodeCount);

  // a unit cylinder standing on its base; the shader narrows it toward the top
  const cylinder = new CylinderGeometry(1, 1, 1, SIDES, 1, true).translate(0, 0.5, 0);
  const tapers = new Float32Array(segmentCount);
  cylinder.setAttribute('taper', new InstancedBufferAttribute(tapers, 1));
  const segmentWood = new Float32Array(segmentCount);
  cylinder.setAttribute('wood', new InstancedBufferAttribute(segmentWood, 1));
  const segments = instances(cylinder, withPlantShader(material(), { isTapered: true, hasBark: true }), segmentCount);
  const depth = withPlantShader(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), { isTapered: true });
  segments.customDepthMaterial = depth;
  resources.push(depth);

  const matrix = new Matrix4();
  const turn = new Quaternion();
  const scale = new Vector3();
  let ball = 0;
  let segment = 0;
  for (const { nodes } of plants) {
    const thickest = nodes[0]?.radius ?? 1;
    const thinnest = nodes.reduce((least, node) => Math.min(least, node.radius), thickest);
    for (const node of nodes) {
      const color = YOUNG_COLOR.clone().lerp(STEM_COLOR, Math.sqrt((node.radius - thinnest) / (thickest - thinnest || 1)));
      matrix.makeScale(node.ballRadius, node.ballRadius, node.ballRadius).setPosition(node.position);
      balls.setMatrixAt(ball, matrix);
      ballWood[ball] = node.wood;
      balls.setColorAt(ball++, color.clone().multiplyScalar(BALL_SHADE));

      if (node.parent < 0) continue;
      const start = nodes[node.parent]!.position;
      const way = node.position.clone().sub(start);
      const length = way.length();
      turn.setFromUnitVectors(UP, way.normalize());
      matrix.compose(start, turn, scale.set(node.baseRadius, length, node.baseRadius));
      segments.setMatrixAt(segment, matrix);
      segments.setColorAt(segment, color);
      segmentWood[segment] = node.wood;
      tapers[segment++] = node.radius / node.baseRadius;
    }
  }

  for (const group of groupFoliage(plants)) {
    const leafMaterial = new MeshStandardMaterial({ roughness: 0.6, vertexColors: true, side: DoubleSide });
    fillLeaves(instances(createLeafGeometry(group.shape, group.droop), leafMaterial, group.leaves.length), group.leaves);
  }

  return {
    object,
    dispose: () => {
      object.removeFromParent();
      for (const resource of resources) resource.dispose();
    },
  };
}

/** leaves that can share one geometry */
function groupFoliage(plants: readonly FieldPlant[]): Foliage[] {
  const groups = new Map<string, Foliage & { leaves: PlantLeaf[] }>();
  for (const { foliage } of plants) {
    if (!foliage || foliage.leaves.length === 0) continue;
    const key = `${foliage.shape}:${foliage.droop}`;
    const group = groups.get(key) ?? { shape: foliage.shape, droop: foliage.droop, leaves: [] };
    for (const leaf of foliage.leaves) group.leaves.push(leaf);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function fillLeaves(mesh: InstancedMesh, leaves: readonly PlantLeaf[]): void {
  const basis = new Matrix4();
  const tint = new Color();
  leaves.forEach((leaf, index) => {
    // upper side toward the sky, so the droop pulls toward the ground on every stem
    const forward = leaf.direction;
    const up = UP.clone().addScaledVector(forward, -forward.y);
    if (up.lengthSq() < 1e-6) up.copy(leaf.along).addScaledVector(forward, -forward.dot(leaf.along));
    up.normalize();
    basis.makeBasis(up.clone().cross(forward), up, forward);
    basis.scale(new Vector3(leaf.size, leaf.size, leaf.size)).setPosition(leaf.position);
    mesh.setMatrixAt(index, basis);
    mesh.setColorAt(index, tint.setScalar(0.85 + 0.3 * leaf.tint));
  });
}
