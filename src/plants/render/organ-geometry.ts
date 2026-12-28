import { BufferAttribute, BufferGeometry, Color, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDropGeometry } from './drop-geometry';
import type { PlantOrgan } from '../core';

/** vertex colors are multiplied by the organ's own color: white takes it as it is */
const PLAIN = new Color(1, 1, 1);
const SHADE = new Color(0.65, 0.65, 0.65);
const HEART = new Color(1.1, 0.75, 0.12);
const STALK = new Color(0.3, 0.6, 0.2);

type Point = [number, number, number];

/** collects single triangles with a color at each corner */
function mesher() {
  const positions: number[] = [];
  const colors: number[] = [];
  const triangle = (a: Point, b: Point, c: Point, first = PLAIN, second = first, third = second): void => {
    positions.push(...a, ...b, ...c);
    for (const color of [first, second, third]) color.toArray(colors, colors.length);
  };
  /** an eight-sided bead */
  const bead = ([x, y, z]: Point, radius: number, long: number, color = PLAIN, shade = SHADE): void => {
    const ring: Point[] = [[x + radius, y, z], [x, y + radius, z], [x - radius, y, z], [x, y - radius, z]];
    ring.forEach((corner, index) => {
      const next = ring[(index + 1) % 4]!;
      triangle(corner, next, [x, y, z + long], color, color, color);
      triangle(next, corner, [x, y, z - long], shade, shade, shade);
    });
  };
  const build = (): BufferGeometry => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    geometry.computeVertexNormals();
    return geometry;
  };
  return { triangle, bead, build };
}

type Mesher = ReturnType<typeof mesher>;

const around = (angle: number, radius: number, z: number): Point => [Math.cos(angle) * radius, Math.sin(angle) * radius, z];

/** petals around a heart, facing +Z */
function petals({ triangle, bead }: Mesher, count: number, spread: number, lift: number): void {
  triangle([-0.02, 0, 0], [0.02, 0, 0], [0, 0, 0.5], STALK);
  for (let petal = 0; petal < count; petal++) {
    const angle = (petal / count) * Math.PI * 2;
    const half = (Math.PI / count) * spread;
    const root: Point = [0, 0, 0.5];
    const left = around(angle - half, 0.34, 0.5 + lift / 2);
    const right = around(angle + half, 0.34, 0.5 + lift / 2);
    triangle(root, left, right, SHADE, PLAIN, PLAIN);
    triangle(left, around(angle, 0.55, 0.5 + lift), right);
  }
  bead([0, 0, 0.54], 0.13, 0.08, HEART, HEART);
}

const SHAPES: Record<Exclude<PlantOrgan['shape'], 'orb' | 'squat' | 'pods'>, (mesher: Mesher) => void> = {
  star: (mesh) => petals(mesh, 5, 0.85, 0.14),
  daisy: (mesh) => petals(mesh, 11, 0.8, 0.02),
  /** a flat head of small flowers on their own rays */
  umbel: ({ triangle }) => {
    const spots: Point[] = [[0, 0, 0.62], ...Array.from({ length: 8 }, (_, index) => around(index * 0.785, 0.4 + 0.06 * (index % 2), 0.5))];
    for (const [x, y, z] of spots) {
      triangle([-0.008, 0, 0], [0.008, 0, 0], [x, y, z], STALK);
      for (let petal = 0; petal < 4; petal++) {
        const [a, b] = [petal * 1.571, (petal + 1) * 1.571];
        triangle([x, y, z + 0.03], [x + Math.cos(a) * 0.14, y + Math.sin(a) * 0.14, z], [x + Math.cos(b) * 0.14, y + Math.sin(b) * 0.14, z]);
      }
    }
  },
  catkin: ({ bead }) => {
    for (let part = 0; part < 5; part++) bead([0, 0, 0.12 + part * 0.19], 0.11 - part * 0.012, 0.13);
  },
  berries: ({ triangle, bead }) => {
    const spots: Point[] = [[0, 0, 0.8], [0.2, 0.05, 0.62], [-0.18, 0.1, 0.58], [0.02, -0.2, 0.55], [0.05, 0.19, 0.42], [-0.12, -0.11, 0.78]];
    for (const [x, y, z] of spots) {
      triangle([-0.012, 0, 0], [0.012, 0, 0], [x, y, z], STALK);
      bead([x, y, z], 0.14, 0.14);
    }
  },
  round: ({ triangle }) => {
    triangle([-0.02, 0, 0], [0.02, 0, 0], [0, 0, 0.3], STALK);
    // two rings of eight corners make it round enough to read as a fruit
    const rings: [number, number][] = [[0.02, 0.22], [0.38, 0.4], [0.42, 0.72], [0.02, 0.95]];
    for (let band = 0; band < rings.length - 1; band++) {
      const [[low, lowZ], [high, highZ]] = [rings[band]!, rings[band + 1]!];
      for (let side = 0; side < 8; side++) {
        const [a, b] = [side * 0.785, (side + 1) * 0.785];
        const color = band === 0 ? SHADE : PLAIN;
        triangle(around(a, low, lowZ), around(b, low, lowZ), around(b, high, highZ), color);
        triangle(around(a, low, lowZ), around(b, high, highZ), around(a, high, highZ), color);
      }
    }
  },
  /** a thin thorn with a sharp end */
  spike: ({ triangle }) => {
    for (let side = 0; side < 4; side++) {
      const [a, b] = [side * 1.571, (side + 1) * 1.571];
      triangle(around(a, 0.09, 0.2), around(b, 0.09, 0.2), [0, 0, 1]);
      triangle(around(b, 0.09, 0.2), around(a, 0.09, 0.2), [0, 0, 0]);
    }
  },
  /** rows of scales, each row narrower */
  cone: ({ triangle }) => {
    for (let row = 0; row < 5; row++) {
      const z = 0.08 + row * 0.18;
      const radius = 0.24 * (1 - (row / 5) ** 2);
      for (let scale = 0; scale < 6; scale++) {
        const angle = scale * 1.047 + row * 0.52;
        triangle(around(angle - 0.6, radius * 0.45, z), around(angle + 0.6, radius * 0.45, z), around(angle, radius, z + 0.24), SHADE, SHADE, PLAIN);
      }
    }
  },
};

/** how much of its height a squat fruit keeps */
const SQUASH = 0.62;

/** radius of a pod's bulb and its corners and rings, as few as still read as round */
const POD_RADIUS = 0.13;
const POD_DETAIL = { radial: 10, bulbRings: 3, shaftRings: 8 };

/** white vertex colors: the instance alone colors the organ */
function paintPlain(geometry: BufferGeometry): BufferGeometry {
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3).fill(1), 3));
  return geometry;
}

/** two drops that part a little from one fixing point, their round bulbs at the shoot */
function createPodPair(): BufferGeometry {
  const reach = 1 - POD_RADIUS;
  const drops = [-1, 1].map((side) =>
    createDropGeometry({ ratio: reach / POD_RADIUS, flat: 0 }, POD_DETAIL)
      .scale(POD_RADIUS, reach, POD_RADIUS)
      .translate(0, POD_RADIUS, 0)
      .rotateX(Math.PI / 2)
      // one a little shorter than the other
      .scale(1, 1, side < 0 ? 0.86 : 1)
      .rotateY(side * Math.atan(0.2)));
  return paintPlain(mergeGeometries(drops));
}

function createBall(): BufferGeometry {
  // around its fixing point, so a shoot ends in the middle of its ball
  const ball = new SphereGeometry(0.5, 20, 14);
  ball.deleteAttribute('uv');
  return paintPlain(ball);
}

/** An organ of length one: fixed at the origin, pointing along +Z. */
export function createOrganGeometry(shape: PlantOrgan['shape']): BufferGeometry {
  // smooth and really round, unlike the others, which are built of flat triangles
  if (shape === 'orb') return createBall();
  // pressed together along the way it hangs
  if (shape === 'squat') return createBall().scale(1, 1, SQUASH);
  if (shape === 'pods') return createPodPair();
  const mesh = mesher();
  SHAPES[shape](mesh);
  return mesh.build();
}

/** the axis the geometries point along */
export const ORGAN_AXIS = new Vector3(0, 0, 1);
