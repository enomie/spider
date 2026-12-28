import { Vector3 } from 'three';
import type { PlantNode } from './grow';
import type { BlossomShape, FruitShape, PlantDefinition } from './plant-definition';
import { createRandom } from './random';

/** a blossom or a fruit */
export interface PlantOrgan {
  /** index of the plant node it sits on */
  node: number;
  shape: BlossomShape | FruitShape;
  /** `#rrggbb` */
  color: string;
  /** where it is fixed to the stem */
  position: Vector3;
  /** where it points from there */
  direction: Vector3;
  size: number;
  /** 0..1, for small differences between organs */
  tint: number;
  /** turn around its own direction, radians */
  roll: number;
}

const UP = new Vector3(0, 1, 0);
/** these pull down with their weight; the others open toward the sky */
const HANGING = new Set<BlossomShape | FruitShape>(['catkin', 'berries', 'round', 'cone', 'orb', 'squat']);
/** chance at a node inside a shoot, as a share of the chance at its tip */
const INNER_SHARE = 0.35;
/** how far an organ strays from straight up or down */
const STRAY = 0.5;

/** the middle of what can be hit: the fixing point, but halfway down for the long pods */
export const organCenter = ({ shape, position, direction, size }: PlantOrgan): Vector3 =>
  shape === 'pods' ? position.clone().addScaledVector(direction, size / 2) : position;

/** puts blossoms and fruits on the twigs of a grown plant; call with the same seed as `growPlant` */
export function placeOrgans(nodes: readonly PlantNode[], { settings, shape }: PlantDefinition, seed: number): PlantOrgan[] {
  const kinds = [
    { shape: settings.blossomShape, color: settings.blossomColor, density: settings.blossomDensity, length: (shape.blossomLength ?? 0) * settings.blossomSize, salt: 0xb105, isAtTips: false },
    { shape: settings.fruitShape, color: settings.fruitColor, density: settings.fruitDensity, length: (shape.fruitLength ?? 0) * settings.fruitSize, salt: 0xf2017, isAtTips: shape.isFruitAtTips ?? false },
  ];
  const isContinued = new Set(nodes.filter((node) => node.parent >= 0 && nodes[node.parent]!.order === node.order)
    .map((node) => node.parent));
  const thickest = shape.tipRadius * settings.thickness * shape.leafReach;
  const ground = nodes[0]!.position.y;
  const organs: PlantOrgan[] = [];

  nodes.forEach((node, index) => {
    if (node.parent < 0 || node.radius > thickest * node.scale) return;
    for (const kind of kinds) {
      if (kind.length <= 0 || (kind.isAtTips && isContinued.has(index))) continue;
      // numbers of its own for every node, so a slider does not reshuffle the others
      const random = createRandom((seed ^ kind.salt) + index * 6151);
      const [chance, around, lean, variation, tint] = [random(), random() * Math.PI * 2, random(), random(), random()];
      if (chance >= kind.density * (isContinued.has(index) ? INNER_SHARE : 1)) continue;
      const isHanging = HANGING.has(kind.shape);
      const aside = new Vector3(Math.cos(around), 0, Math.sin(around));
      // pods stick out sideways, a little up; the others point straight down or up
      const direction = kind.shape === 'pods'
        ? aside.clone().addScaledVector(UP, lean * STRAY).normalize()
        : UP.clone().multiplyScalar(isHanging ? -1 : 1).addScaledVector(aside, lean * STRAY).normalize();
      const position = node.position.clone().addScaledVector(isHanging ? direction : aside, node.radius);
      const size = kind.length * node.scale * (0.75 + 0.5 * variation);
      if (isHanging && position.y - size < ground) continue;
      organs.push({ node: index, shape: kind.shape, color: kind.color, position, direction, size, tint, roll: around });
    }
  });
  return organs;
}
