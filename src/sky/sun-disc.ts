import { AdditiveBlending, BackSide, IcosahedronGeometry, Mesh, NodeMaterial, Vector3, type Node } from 'three/webgpu';
import { float, modelViewProjection, smoothstep, uniform, vec4 } from 'three/tsl';
import { sunRays } from './sun-rays';

/** just in front of the far plane, so everything solid hides the sun */
const DEPTH = 0.9999999;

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

  const object = new Mesh(new IcosahedronGeometry(10, 2), material);
  object.frustumCulled = false;
  object.renderOrder = renderOrder;
  object.matrixAutoUpdate = false;
  object.matrixWorldAutoUpdate = false;
  object.onBeforeRender = (_renderer, _scene, camera) => {
    const { elements } = camera.matrixWorld;
    object.matrixWorld.setPosition(elements[12]!, elements[13]!, elements[14]!);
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
