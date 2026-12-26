import { BufferAttribute, BufferGeometry, InstancedMesh, MeshStandardNodeMaterial, Vector2 } from 'three/webgpu';
import {
  attribute,
  bool,
  cameraPosition,
  distance,
  float,
  instanceIndex,
  mix,
  mx_cell_noise_float,
  positionLocal,
  positionWorld,
  select,
  smoothstep,
  uniform,
  varying,
  vec3,
} from 'three/tsl';
import { ORIGIN } from '../world/suspension/shared/origin';
import { groundColor, groundOrigin, groundPosition } from './ground-color';
import { isSoil, updateSoil } from './soil';
import { buildPatch, buildPatchIndex, isOffCenter, LAWN_FADE, snapToPatch } from './lawn-patch';

const SHELLS = 14;
/** length of the longest blade, meters */
const BLADE_HEIGHT = 0.045;
/** blade cells per meter */
const BLADE_DENSITY = 90;
/** same for the distance to the camera, where single blades would only flicker */
const CAMERA_FADE = { from: 14, to: 24 };
/** brightness at the root and at the tip of a blade */
const SHADE = { root: 0.62, tip: 1.1 };

/** Short grass in shells, on the terrain around the creature, thinning out into the terrain color. */
export function createLawn() {
  const creature = uniform(new Vector2());
  const patch = uniform(new Vector2());

  const material = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.02 });
  // 1..0 from the outermost to the lowest shell: drawn top down, so the covered ones fail the depth test unshaded
  const layer = float(SHELLS).sub(instanceIndex.toFloat()).div(SHELLS);
  const worldXZ = positionWorld.xz;
  const near = smoothstep(LAWN_FADE.from, LAWN_FADE.to, distance(worldXZ, creature))
    .oneMinus()
    .mul(smoothstep(CAMERA_FADE.from, CAMERA_FADE.to, distance(positionWorld, cameraPosition)).oneMinus());
  const vertexNear = smoothstep(LAWN_FADE.from, LAWN_FADE.to, distance(positionLocal.xz.add(patch), creature)).oneMinus();
  material.positionNode = positionLocal.add(vec3(0, layer.mul(BLADE_HEIGHT).mul(vertexNear), 0));

  // cells are fixed to the ground; each blade has its own length, and fewer remain toward the edge
  const blade = mx_cell_noise_float(groundPosition.mul(BLADE_DENSITY));
  const level = layer.toVarying();
  const isOffRoad = varying(attribute<'float'>('road', 'float')).lessThan(0.5);
  // the soil is only asked about where a blade would stand
  material.maskNode = select(blade.mul(near).greaterThan(level).and(isOffRoad), isSoil(groundPosition).not(), bool(false));

  const shade = mix(float(1), mix(float(SHADE.root), float(SHADE.tip), level), near);
  material.colorNode = groundColor().mul(shade);

  const geometry = new BufferGeometry();
  const center = { x: NaN, z: NaN };
  const mesh = new InstancedMesh(geometry, material, SHELLS);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const rebuild = (x: number, z: number): void => {
    center.x = snapToPatch(x);
    center.z = snapToPatch(z);
    const { position, road } = buildPatch(center.x, center.z);
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('road', new BufferAttribute(road, 1));
    if (!geometry.index) geometry.setIndex(buildPatchIndex());
    geometry.computeVertexNormals();
    for (const name of ['position', 'road', 'normal']) geometry.getAttribute(name).needsUpdate = true;
  };

  return {
    mesh,
    /** call each frame with the local position of the creature */
    update(x: number, z: number): void {
      const atX = x + ORIGIN.x;
      const atZ = z + ORIGIN.z;
      if (Number.isNaN(center.x) || isOffCenter(atX, center.x) || isOffCenter(atZ, center.z)) rebuild(atX, atZ);
      mesh.position.set(center.x - ORIGIN.x, 0, center.z - ORIGIN.z);
      patch.value.set(mesh.position.x, mesh.position.z);
      creature.value.set(x, z);
      groundOrigin.value.set(ORIGIN.x, ORIGIN.z);
      updateSoil(atX, atZ);
    },
  };
}
