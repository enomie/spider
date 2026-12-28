import { BufferGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { attribute, cameraPosition, cross, modelWorldMatrixInverse, positionGeometry, vec4 } from 'three/tsl';
import type { Skin } from '../../shared/creature-definition';
import type { Decoration } from './decoration';
import { createEnvironmentMap } from './environment-map';
import { createOrbMaterial, createSkinMaterial, createWetMaterial, type SkinMaterial } from './skin-materials';

/** a geometry the pool can draw; equal keys mean an equal surface */
export interface PoolShape {
  key: string;
  create(): BufferGeometry;
}

export interface PoolLook {
  /** `wet` is the dark or colored point of a weapon, `orb` a glowing eye */
  skin: Skin | 'wet' | 'orb';
  color: number;
  roughness: number;
  /** what is drawn on it; left out: plain */
  decoration?: Decoration | undefined;
}

export interface PoolPart {
  /** takes position, rotation and scale over and shows the part */
  set(place: Object3D): void;
  hide(): void;
  /** a mesh of its own where the part was placed last; it shares geometry data and material with the pool */
  copy(): InstancedMesh;
  release(): void;
}

export interface InstancePool {
  /** add it to the scene once; parts are placed in its space */
  root: Group;
  take(shape: PoolShape, look: PoolLook): PoolPart;
  dispose(): void;
}

interface Tip {
  index: number;
  place: Matrix4;
  scale: Vector3;
  isShown: boolean;
}

const FIRST_CAPACITY = 16;
/** the size of each instance, for grain that is measured in meters and stays on the part */
const SCALE_ATTRIBUTE = 'partScale';
/** where each instance is and how it is turned, for skin that looks into the part */
const PLACE_ATTRIBUTE = 'partPlace';
const TURN_ATTRIBUTE = 'partTurn';
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** the camera in the space of the unit geometry of an instance */
function cameraInPart() {
  const offset = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(attribute<'vec3'>(PLACE_ATTRIBUTE, 'vec3'));
  const turn = attribute<'vec4'>(TURN_ATTRIBUTE, 'vec4');
  // turned back: by the conjugate of the turn of the instance
  const axis = turn.xyz.negate();
  const turned = offset.add(cross(axis, cross(axis, offset).add(offset.mul(turn.w))).mul(2));
  return turned.div(attribute<'vec3'>(SCALE_ATTRIBUTE, 'vec3'));
}

/**
 * Draws repeated parts of any number of creatures, such as drop tips and joint balls: all of the same shape and look
 * are one instanced mesh. Creatures that are given the same pool share them.
 */
export function createInstancePool(sunDirection: Vector3): InstancePool {
  const root = new Group();
  const environment = createEnvironmentMap();
  const batches = new Map<string, ReturnType<typeof createBatch>>();

  const createBatch = (key: string, shape: PoolShape, look: PoolLook) => {
    const base = shape.create();
    const place = positionGeometry.mul(attribute<'vec3'>(SCALE_ATTRIBUTE, 'vec3'));
    const material: SkinMaterial =
      look.skin === 'wet'
        ? createWetMaterial(look.color, environment)
        : look.skin === 'orb'
          ? createOrbMaterial(look.color, environment)
          : createSkinMaterial(look.skin, look.color, look.roughness, environment, look.decoration ?? { shape: 'segment' }, sunDirection, place, look.skin === 'translucent' ? cameraInPart() : undefined);
    const tips: Tip[] = [];
    /** an instanced mesh with its own sizes over the shared surface */
    const createMesh = (capacity: number): InstancedMesh => {
      const geometry = new BufferGeometry();
      geometry.setIndex(base.getIndex());
      for (const name of ['position', 'normal']) geometry.setAttribute(name, base.getAttribute(name));
      geometry.setAttribute(SCALE_ATTRIBUTE, new InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
      if (look.skin === 'translucent') {
        geometry.setAttribute(PLACE_ATTRIBUTE, new InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
        geometry.setAttribute(TURN_ATTRIBUTE, new InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
      }
      const mesh = new InstancedMesh(geometry, material, capacity);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // the instances move far from where the mesh was first measured
      mesh.frustumCulled = false;
      mesh.count = 0;
      root.add(mesh);
      return mesh;
    };
    let capacity = FIRST_CAPACITY;
    let mesh = createMesh(capacity);

    const position = new Vector3();
    const turn = new Quaternion();
    const size = new Vector3();
    const writePlace = (target: InstancedMesh, index: number, matrix: Matrix4): void => {
      if (look.skin !== 'translucent') return;
      matrix.decompose(position, turn, size);
      const places = target.geometry.getAttribute(PLACE_ATTRIBUTE) as InstancedBufferAttribute;
      const turns = target.geometry.getAttribute(TURN_ATTRIBUTE) as InstancedBufferAttribute;
      places.setXYZ(index, position.x, position.y, position.z);
      turns.setXYZW(index, turn.x, turn.y, turn.z, turn.w);
      places.needsUpdate = turns.needsUpdate = true;
    };
    const write = (tip: Tip): void => {
      mesh.setMatrixAt(tip.index, tip.isShown ? tip.place : HIDDEN);
      mesh.instanceMatrix.needsUpdate = true;
      writePlace(mesh, tip.index, tip.place);
      const sizes = mesh.geometry.getAttribute(SCALE_ATTRIBUTE) as InstancedBufferAttribute;
      const kept = [sizes.getX(tip.index), sizes.getY(tip.index), sizes.getZ(tip.index)];
      if (tip.scale.toArray().every((value, axis) => Math.fround(value) === kept[axis])) return;
      sizes.setXYZ(tip.index, tip.scale.x, tip.scale.y, tip.scale.z);
      sizes.needsUpdate = true;
    };
    const discard = (old: InstancedMesh): void => {
      old.removeFromParent();
      old.geometry.dispose();
      old.dispose();
    };

    return {
      take(): PoolPart {
        if (tips.length === capacity) {
          discard(mesh);
          mesh = createMesh((capacity *= 2));
          tips.forEach(write);
        }
        const tip: Tip = { index: tips.length, place: new Matrix4(), scale: new Vector3(), isShown: false };
        tips.push(tip);
        mesh.count = tips.length;
        write(tip);
        return {
          set(place) {
            tip.place.compose(place.position, place.quaternion, place.scale);
            tip.scale.copy(place.scale);
            tip.isShown = true;
            write(tip);
          },
          hide() {
            tip.isShown = false;
            write(tip);
          },
          copy() {
            const single = createMesh(1);
            single.removeFromParent();
            single.count = 1;
            single.position.setFromMatrixPosition(tip.place);
            const local = tip.place.clone().setPosition(0, 0, 0);
            single.setMatrixAt(0, local);
            writePlace(single, 0, local);
            (single.geometry.getAttribute(SCALE_ATTRIBUTE) as InstancedBufferAttribute).setXYZ(0, tip.scale.x, tip.scale.y, tip.scale.z);
            return single;
          },
          release() {
            const last = tips.pop()!;
            if (last !== tip) {
              last.index = tip.index;
              tips[last.index] = last;
              write(last);
            }
            mesh.count = tips.length;
            if (tips.length) return;
            batches.delete(key);
            this.hide = this.release = () => {};
            discard(mesh);
            material.dispose();
          },
        };
      },
      dispose() {
        discard(mesh);
        material.dispose();
      },
    };
  };

  return {
    root,
    take(shape, look) {
      const key = JSON.stringify([shape.key, look.skin, look.color, look.roughness, look.decoration]);
      let batch = batches.get(key);
      if (!batch) batches.set(key, (batch = createBatch(key, shape, look)));
      return batch.take();
    },
    dispose() {
      for (const batch of batches.values()) batch.dispose();
      batches.clear();
      environment.dispose();
      root.removeFromParent();
    },
  };
}
