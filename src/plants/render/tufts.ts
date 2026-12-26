import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, MeshStandardNodeMaterial,
  Quaternion, Vector2, Vector3,
} from 'three/webgpu';
import { cameraViewMatrix, distance, float, positionWorld, uniform, vec4 } from 'three/tsl';
import { createRandom } from '../core';
import { ditherMask } from './fade';

export const TUFT_KINDS = ['cushion', 'arching', 'panicle'] as const;
export type TuftKind = (typeof TUFT_KINDS)[number];

interface TuftShape {
  blades: number;
  /** longest blade, meters */
  length: number;
  width: number;
  /** radius of the ground the blades start from */
  spread: number;
  /** how far a blade leans out at its root and how much further by its tip, radians */
  lean: number;
  bend: number;
  hasSeeds: boolean;
}

const SHAPES: Record<TuftKind, TuftShape> = {
  cushion: { blades: 46, length: 0.15, width: 0.022, spread: 0.17, lean: 0.55, bend: 0.8, hasSeeds: false },
  arching: { blades: 38, length: 0.33, width: 0.026, spread: 0.09, lean: 0.25, bend: 1.9, hasSeeds: false },
  panicle: { blades: 24, length: 0.24, width: 0.013, spread: 0.07, lean: 0.15, bend: 0.5, hasSeeds: true },
};

const ROOT = new Color(0.1, 0.18, 0.06);
const TIP = new Color(0.4, 0.58, 0.18);
const SEED = new Color(0.55, 0.47, 0.24);
const PARTS = 4;

/** one tuft standing at the origin */
export function createTuftGeometry(kind: TuftKind): BufferGeometry {
  const shape = SHAPES[kind];
  const random = createRandom(TUFT_KINDS.indexOf(kind) + 1);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const add = (point: Vector3, color: Color): number => {
    positions.push(point.x, point.y, point.z);
    colors.push(color.r, color.g, color.b);
    return positions.length / 3 - 1;
  };

  for (let blade = 0; blade < shape.blades; blade++) {
    const around = random() * Math.PI * 2;
    const out = new Vector3(Math.cos(around), 0, Math.sin(around));
    const side = new Vector3(-out.z, 0, out.x);
    const point = out.clone().multiplyScalar(shape.spread * Math.sqrt(random()));
    const length = shape.length * (0.55 + 0.45 * random());
    const lean = shape.lean * (0.4 + 0.9 * random());
    for (let part = 0; part <= PARTS; part++) {
      const share = part / PARTS;
      const half = shape.width * (1 - share ** 2) * 0.5;
      const color = ROOT.clone().lerp(TIP, share);
      const left = add(point.clone().addScaledVector(side, -half), color);
      add(point.clone().addScaledVector(side, half), color);
      if (part > 0) indices.push(left - 2, left - 1, left, left - 1, left + 1, left);
      const angle = lean + shape.bend * share;
      point.addScaledVector(out, (Math.sin(angle) * length) / PARTS);
      point.y = Math.max(0.005, point.y + (Math.cos(angle) * length) / PARTS);
    }
    // every third stalk of a panicle grass ends in a few seeds
    if (!shape.hasSeeds || blade % 3 !== 0) continue;
    for (let seed = 0; seed < 5; seed++) {
      const at = point.clone().add(new Vector3(random() - 0.5, -random(), random() - 0.5).multiplyScalar(0.035));
      const first = add(at.clone().setY(at.y + 0.012), SEED);
      add(at.clone().addScaledVector(side, 0.005), SEED);
      add(at.clone().addScaledVector(side, -0.005), SEED);
      indices.push(first, first + 1, first + 2);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export interface Tuft {
  kind: TuftKind;
  position: Vector3;
  turn: number;
  size: number;
}

/**
 * Many tufts, one draw call per kind. They dissolve between `from` and `to` meters around `focus`, a point the host
 * moves in world coordinates.
 */
export function createTuftField(capacity: number, from: number, to: number) {
  const focus = uniform(new Vector2());
  const material = new MeshStandardNodeMaterial({ roughness: 0.95, vertexColors: true, side: DoubleSide });
  // lit like the ground it covers, from both sides alike
  material.normalNode = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.normalize();
  material.maskNode = ditherMask(float(to).sub(distance(positionWorld.xz, focus)).div(to - from).clamp(0, 1));

  const meshes = TUFT_KINDS.map((kind) => {
    const mesh = new InstancedMesh(createTuftGeometry(kind), material, capacity);
    mesh.count = 0;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  });
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);

  return {
    meshes,
    focus: focus.value,
    set(tufts: readonly Tuft[]): void {
      for (const mesh of meshes) mesh.count = 0;
      for (const { kind, position, turn: angle, size } of tufts) {
        const mesh = meshes[TUFT_KINDS.indexOf(kind)]!;
        if (mesh.count >= capacity) continue;
        matrix.compose(position, turn.setFromAxisAngle(up, angle), new Vector3(size, size, size));
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
