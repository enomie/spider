import { AdditiveBlending, BackSide, Mesh, NodeMaterial, Quaternion, SphereGeometry, Vector3, type Node } from 'three/webgpu';
import { float, modelViewProjection, smoothstep, uniform, vec4 } from 'three/tsl';
import { SUN_RADIUS, sunRays } from './sun-rays';

/** just in front of the far plane, so everything solid hides the sun */
const DEPTH = 0.9999999;
/** how far from the sun anything of it can still be seen, in disc radii */
const REACH = 24;
const UP = new Vector3(0, 1, 0), SCALE = new Vector3(1, 1, 1);

export interface SunDiscOptions {
  /** unit vector toward the sun; change it in place to move the sun */
  sunDirection: Vector3;
  /** size of the sun disc against the real sun */
  sunSize?: number;
  /** brightness of the flickering rays around the disc; 0 turns them off */
  rayStrength?: number;
  /** brightness of the disc itself */
  brightness?: number;
  color?: number | [number, number, number];
  /**
   * Where the disc is drawn among the transparent things. Give what has to cover the sun (clouds) a higher one.
   */
  renderOrder?: number;
}

/**
 * The sun disc with its flickering rays, for games that draw their own sky. `object` goes into the scene; it follows
 * every camera that draws it.
 */
export function createSunDisc(options: SunDiscOptions) {
  const { sunDirection, sunSize = 2.5, rayStrength = 0.4, brightness = 12, color = [1, 0.9, 0.7], renderOrder = -2 } = options;
  const rays = sunRays(sunDirection, sunSize, rayStrength);
  const tint = typeof color === 'number'
    ? new Vector3((color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255)
    : new Vector3(...color);
  const disc = float(1).sub(smoothstep(0.85, 1.1, rays.distance)).mul(rays.isAhead);

  const material = new NodeMaterial();
  material.side = BackSide;
  material.transparent = true;
  material.depthWrite = false;
  material.fog = false;
  material.lights = false;
  material.blending = AdditiveBlending;
  material.outputNode = vec4(rays.light.add(uniform(tint).mul(disc).mul(brightness)), 1);
  // the depth is set at the corners, not per pixel: so the GPU skips what is covered before it works out its light
  const clip = modelViewProjection as Node<'vec4'>;
  material.vertexNode = vec4(clip.xy, clip.w.mul(DEPTH), clip.w);

  // only the piece of sky round the sun is drawn: a cap of a ball round the camera, turned towards the sun
  const reach = Math.min(Math.PI, SUN_RADIUS * sunSize * REACH);
  const object = new Mesh(new SphereGeometry(10, 32, 8, 0, Math.PI * 2, 0, reach), material);
  const turn = new Quaternion(), eye = new Vector3();
  object.frustumCulled = false;
  object.renderOrder = renderOrder;
  object.matrixAutoUpdate = false;
  object.matrixWorldAutoUpdate = false;
  object.onBeforeRender = (_renderer, _scene, camera) => {
    turn.setFromUnitVectors(UP, sunDirection);
    object.matrixWorld.compose(eye.setFromMatrixPosition(camera.matrixWorld), turn, SCALE);
    object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
    rays.update();
  };

  return {
    object,
    dispose(): void {
      object.removeFromParent();
      object.geometry.dispose();
      material.dispose();
    },
  };
}
