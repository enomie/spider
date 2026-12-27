import {
  Box3, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, HemisphereLight, MeshStandardNodeMaterial,
  OrthographicCamera, RenderTarget, Scene, Vector3, type WebGPURenderer,
} from 'three/webgpu';
import { attribute, cameraViewMatrix, vec4 } from 'three/tsl';
import { movePlant } from '../core';
import { ditherMask } from './fade';
import { createPlantField, type FieldPlant } from './plant-field';

/** texture height in pixels; the width follows the plant */
const HEIGHT = 512;
/** pixels more transparent than this are cut away */
const CUT = 0.3;
/** light of the photograph, as shares of the plain color: from the sun above and from all around */
const BAKE_SUN = 1.3;
const BAKE_SKY = 0.25;
/** keeps the pictures, seen under the full sun, as dark as the plants that shade themselves */
const PICTURE_SHADE = 0.7;
const SHADOW_SIZE = 1024;

/** a flat stand-in of one plant for far away: two crossed pictures of it */
export interface Impostor {
  geometry: BufferGeometry;
  material: MeshStandardNodeMaterial;
  dispose: () => void;
}

/** Photographs a plant standing at the origin from two sides, with a sun of its own. */
export function createImpostor(renderer: WebGPURenderer, plant: FieldPlant): Impostor {
  let field = createPlantField([plant]);
  const around = new Box3().setFromObject(field.object);
  const half = Math.max(-around.min.x, around.max.x, -around.min.z, around.max.z);
  // both views in one picture: beside the plant a second one, turned a quarter
  const beside = movePlant({ nodes: plant.nodes, leaves: plant.foliage?.leaves ?? [], organs: plant.organs }, new Vector3(half * 2, 0, 0), -Math.PI / 2);
  field.dispose();
  field = createPlantField([
    plant,
    { nodes: beside.nodes, organs: beside.organs, bark: plant.bark, foliage: plant.foliage && { ...plant.foliage, leaves: beside.leaves } },
  ]);
  const scene = new Scene();
  // lit and shadowed once, so the picture keeps the light and dark of a real crown
  const sun = new DirectionalLight(0xffffff, Math.PI * BAKE_SUN);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
  scene.add(field.object, sun, sun.target, new HemisphereLight(0xffffff, 0x404040, Math.PI * BAKE_SKY));
  const box = new Box3().setFromObject(field.object);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  const camera = new OrthographicCamera(-half * 2, half * 2, size.y / 2, -size.y / 2, 0.1, half * 8 + 1);
  camera.position.set(half, centre.y, half * 4);
  const reach = size.length() / 2;
  sun.target.position.set(half, centre.y, 0);
  sun.position.set(0.4, 1, 0.7).setLength(reach * 2).add(sun.target.position);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, far: reach * 4 });
  sun.shadow.camera.updateProjectionMatrix();

  const width = Math.max(128, Math.min(HEIGHT * 2, Math.round((HEIGHT * 4 * half) / size.y)));
  const target = new RenderTarget(width, HEIGHT, { generateMipmaps: true });
  const clear = renderer.getClearColor(new Color());
  const alpha = renderer.getClearAlpha();
  const before = renderer.getRenderTarget();
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(before);
  renderer.setClearColor(clear, alpha);
  field.dispose();
  sun.shadow.dispose();

  const geometry = crossedQuads(half, box.min.y, box.max.y);
  const material = new MeshStandardNodeMaterial({ map: target.texture, alphaTest: CUT, side: DoubleSide, roughness: 1 });
  material.color.setScalar(PICTURE_SHADE);
  material.maskNode = ditherMask(attribute<'float'>('fade', 'float'));
  // lit as if facing the sky, from both sides alike
  material.normalNode = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.normalize();
  return {
    geometry,
    material,
    dispose: () => {
      target.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** two upright quads at right angles, both carrying the whole picture */
function crossedQuads(half: number, bottom: number, top: number): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  // the first quad shows the view from +z, the second the view from +x, each in its half of the picture
  for (const [x, z, mirror, offset] of [[1, 0, 1, 0], [0, 1, -1, 0.5]] as const) {
    const first = positions.length / 3;
    for (const [side, up] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const) {
      positions.push(x * side * half, up ? top : bottom, z * side * half);
      // a render target has its first row at the top
      uvs.push(offset + (mirror * side + 1) / 4, 1 - up);
    }
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
