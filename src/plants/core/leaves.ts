import { MathUtils, Vector3 } from 'three';
import type { PlantNode } from './grow';
import type { LeafShape, PlantDefinition } from './plant-definition';
import { createRandom } from './random';

export interface PlantLeaf {
  /** index of the plant node it sits on */
  node: number;
  /** where the stalk leaves the stem */
  position: Vector3;
  /** away from the stem, square to it */
  outward: Vector3;
  /** direction of the stem toward its tip */
  along: Vector3;
  /** where stalk and blade start to point, before they droop */
  direction: Vector3;
  /** length of stalk and blade */
  size: number;
  /** 0..1, for small differences between leaves */
  tint: number;
  /** twist around its own direction, radians */
  roll?: number;
}

/** angle between the stem and the start of a leaf, in degrees; grass hugs its stem */
const STEM_ANGLE: Record<LeafShape, number> = { lanceolate: 45, ovate: 55, heart: 60, grass: 22, needles: 50, frond: 40 };
const GOLDEN_ANGLE = 2.4;
/** how much smaller the leaves of the youngest node of an axis are */
const YOUNG_SHRINK = 0.35;
/** how unevenly a rosette grows: swing around the stem and twist in radians, lean in degrees, length as factors */
const ROSETTE = { swing: 1.4, twist: 1.6, lean: { from: 8, to: 85 }, length: { from: 0.4, to: 1.2 } };
/** keeps the leaves of low nodes out of the ground */
const GROUND_REACH = 1.2;

/** puts leaves at the leaf places of a grown plant; call with the same seed as `growPlant` */
export function placeLeaves(nodes: readonly PlantNode[], { settings, shape }: PlantDefinition, seed: number): PlantLeaf[] {
  const random = createRandom(seed ^ 0x5eaf);
  const isContinued = new Set(nodes.filter((node) => node.parent >= 0 && nodes[node.parent]!.order === node.order)
    .map((node) => node.parent));
  const leaves: PlantLeaf[] = [];
  const ground = nodes[0]!;

  nodes.forEach((node, index) => {
    if (node.parent < 0) return;
    const along = node.position.clone().sub(nodes[node.parent]!.position).normalize();
    const isTwig = node.radius <= shape.tipRadius * settings.thickness * shape.leafReach * node.scale;
    if (!isTwig) return;
    const age = isContinued.has(index) ? 1 : 1 - YOUNG_SHRINK;
    const height = node.position.distanceTo(ground.position);
    const start = nodes[node.parent]!.position;

    /** `back` moves the leaf down the segment toward the parent, `turn` around the stem */
    const add = (leafDirection: Vector3, draw: () => number, back: number, turn: number): void => {
      // drawn for every place, so the density does not reshuffle the leaves
      const chance = draw();
      const variation = draw();
      const tint = draw();
      if (chance >= settings.leafDensity) return;
      // numbers of its own, so other plants stay as they are
      const wild = shape.isRosette ? createRandom(seed + Math.floor(tint * 1e9)) : null;

      // a segment held above the ground runs differently than it grew, so square up again
      const outward = leafDirection.clone().addScaledVector(along, -leafDirection.dot(along)).normalize()
        .applyAxisAngle(along, turn + (wild ? (wild() - 0.5) * ROSETTE.swing : 0));
      const angle = MathUtils.degToRad(wild
        ? MathUtils.lerp(ROSETTE.lean.from, ROSETTE.lean.to, wild())
        : STEM_ANGLE[settings.leafShape] * (0.85 + 0.3 * tint));
      const length = wild ? MathUtils.lerp(ROSETTE.length.from, ROSETTE.length.to, wild()) : 0.85 + 0.3 * variation;
      leaves.push({
        node: index,
        position: node.position.clone().lerp(start, back).addScaledVector(outward, node.radius),
        outward,
        along,
        direction: along.clone().multiplyScalar(Math.cos(angle)).addScaledVector(outward, Math.sin(angle)),
        size: Math.min(shape.leafLength * node.scale * settings.leafSize * age * length, shape.isRosette ? Infinity : height * GROUND_REACH),
        tint,
        roll: wild ? (wild() - 0.5) * ROSETTE.twist : 0,
      });
    };

    for (const leafDirection of node.leafDirections) add(leafDirection, random, 0, 0);
    // the rest of a cluster has numbers of its own, so the cluster size does not reshuffle the others
    const own = createRandom(seed + index * 7919);
    for (const leafDirection of node.leafDirections) {
      for (let extra = 1; extra < settings.leafCluster; extra++) {
        add(leafDirection, own, extra / settings.leafCluster, extra * GOLDEN_ANGLE);
      }
    }
  });
  return leaves;
}
