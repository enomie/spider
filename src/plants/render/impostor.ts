import {
  Box3, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, HemisphereLight, MeshStandardNodeMaterial,
  OrthographicCamera, RenderTarget, Scene, Vector3, type Node, type WebGPURenderer,
} from 'three/webgpu';
import { attribute, materialColor, normalLocal, texture, transformNormalToView, uv, vec2 } from 'three/tsl';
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
/** pixels of one plant in an atlas; its two views stand side by side */
const CELL = { width: 512, height: 256 };
/** clear rim of an atlas cell, so smaller mip levels do not bleed into the next one */
const PADDING = 0.04;

/** a flat stand-in of one plant for far away: two crossed pictures of it */
export interface Impostor {
  geometry: BufferGeometry;
  material: MeshStandardNodeMaterial;
  dispose: () => void;
}

/** A plant and, turned a quarter, a second one beside it, lit and shadowed once: what one picture shows. */
function stagePlant(plant: FieldPlant) {
  let field = createPlantField([plant]);
  const around = new Box3().setFromObject(field.object);
  const half = Math.max(-around.min.x, around.max.x, -around.min.z, around.max.z);
  const beside = movePlant({ nodes: plant.nodes, leaves: plant.foliage?.leaves ?? [], organs: plant.organs }, new Vector3(half * 2, 0, 0), -Math.PI / 2);
  field.dispose();
  field = createPlantField([
    plant,
    { nodes: beside.nodes, organs: beside.organs, bark: plant.bark, foliage: plant.foliage && { ...plant.foliage, leaves: beside.leaves } },
  ]);
  const scene = new Scene();
  // so the picture keeps the light and dark of a real crown
  const sun = new DirectionalLight(0xffffff, Math.PI * BAKE_SUN);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
  const sky = new HemisphereLight(0xffffff, 0x404040, Math.PI * BAKE_SKY);
  scene.add(field.object, sun, sun.target, sky);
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
  return {
    scene, camera, half, height: size.y, bottom: box.min.y, top: box.max.y,
    /**
     * Takes the lights away: what shines of itself is all that stays visible. Dimming them would not do, as a light
     * is read only once per frame.
     */
    darken: () => scene.remove(sun, sun.target, sky),
    dispose: () => {
      field.dispose();
      sun.shadow.dispose();
    },
  };
}

/** draws with a clear background and leaves the renderer as it was */
function photograph(renderer: WebGPURenderer, target: RenderTarget, draw: () => void): void {
  const clear = renderer.getClearColor(new Color());
  const alpha = renderer.getClearAlpha();
  const before = renderer.getRenderTarget();
  const { autoClear } = renderer;
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(target);
  draw();
  renderer.setRenderTarget(before);
  renderer.setClearColor(clear, alpha);
  renderer.autoClear = autoClear;
}

/** the look of the pictures; lit as if facing the sky of the plant, from both sides alike, and shining where `glow` does */
function pictureMaterial(map: RenderTarget['texture'], glow: RenderTarget['texture'], at?: Node<'vec2'>): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ alphaTest: CUT, side: DoubleSide, roughness: 1 });
  // an own place in the map replaces the look-up of the material, but keeps its color
  if (at) material.colorNode = texture(map, at).mul(materialColor);
  else material.map = map;
  material.color.setScalar(PICTURE_SHADE);
  material.emissiveNode = (at ? texture(glow, at) : texture(glow)).rgb;
  material.normalNode = transformNormalToView(normalLocal.toVarying()).normalize();
  return material;
}

/** Photographs a plant standing at the origin from two sides, with a sun of its own. */
export function createImpostor(renderer: WebGPURenderer, plant: FieldPlant): Impostor {
  const stage = stagePlant(plant);
  const width = Math.max(128, Math.min(HEIGHT * 2, Math.round((HEIGHT * 4 * stage.half) / stage.height)));
  const target = new RenderTarget(width, HEIGHT, { generateMipmaps: true });
  photograph(renderer, target, () => renderer.render(stage.scene, stage.camera));
  const glow = new RenderTarget(width, HEIGHT, { generateMipmaps: true });
  stage.darken();
  photograph(renderer, glow, () => renderer.render(stage.scene, stage.camera));
  stage.dispose();

  const geometry = createPictureQuads(stage.half, stage.bottom, stage.top);
  const material = pictureMaterial(target.texture, glow.texture);
  material.maskNode = ditherMask(attribute<'float'>('fade', 'float'));
  return {
    geometry,
    material,
    dispose: () => {
      target.dispose();
      glow.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** where in an atlas of `count` plants a picture lies */
export function pictureCell(index: number, count: number): { column: number; row: number; columns: number; rows: number } {
  const columns = Math.ceil(Math.sqrt((count * CELL.height) / CELL.width));
  return { column: index % columns, row: Math.floor(index / columns), columns, rows: Math.ceil(count / columns) };
}

/** flat stand-ins of several plants that share one picture, so all of them are drawn in one call */
export interface ImpostorAtlas extends Impostor {
  /** of each plant: half its width, and its lowest and highest point */
  sizes: { half: number; bottom: number; top: number }[];
}

/**
 * Photographs plants standing at the origin into one texture. The geometry is one unit wide to each side and one
 * high: scale each instance to the size of its plant, set it on `bottom`, and say which plant it shows in the
 * per-instance attribute `picture`.
 */
export function createImpostorAtlas(renderer: WebGPURenderer, plants: readonly FieldPlant[]): ImpostorAtlas {
  const { columns, rows } = pictureCell(0, plants.length);
  const target = new RenderTarget(columns * CELL.width, rows * CELL.height, { generateMipmaps: true });
  const glow = new RenderTarget(target.width, target.height, { generateMipmaps: true });
  const sizes: ImpostorAtlas['sizes'] = [];
  const stages = plants.map((plant) => stagePlant(plant));
  /** draws every plant into its cell of `into` */
  const fill = (into: RenderTarget): void => photograph(renderer, into, () => {
    stages.forEach((stage, i) => {
      const { column, row } = pictureCell(i, plants.length);
      into.viewport.set(column * CELL.width, row * CELL.height, CELL.width, CELL.height);
      // the first picture clears the whole atlas, the others are added to it
      renderer.autoClear = i === 0;
      renderer.render(stage.scene, stage.camera);
    });
    into.viewport.set(0, 0, into.width, into.height);
  });
  for (const stage of stages) {
    // a wider view than the plant leaves the clear rim around it
    stage.camera.zoom = 1 - PADDING * 2;
    stage.camera.updateProjectionMatrix();
    const grow = 1 / stage.camera.zoom, middle = (stage.top + stage.bottom) / 2;
    sizes.push({ half: stage.half * grow, bottom: middle - (stage.height * grow) / 2, top: middle + (stage.height * grow) / 2 });
  }
  fill(target);
  for (const stage of stages) stage.darken();
  fill(glow);
  for (const stage of stages) stage.dispose();

  const geometry = createPictureQuads();
  const picture = attribute<'float'>('picture', 'float');
  const cell = vec2(picture.mod(columns), picture.div(columns).floor());
  const material = pictureMaterial(target.texture, glow.texture, uv().add(cell).div(vec2(columns, rows)));
  return {
    geometry,
    material,
    sizes,
    dispose: () => {
      target.dispose();
      glow.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** two upright quads at right angles, both carrying the whole picture */
export function createPictureQuads(half = 1, bottom = 0, top = 1): BufferGeometry {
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
  // not the faces of the quads: the plant is lit from its own sky, however it is turned
  geometry.setAttribute('normal', new Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return geometry;
}
