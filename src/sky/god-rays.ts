import { NodeMaterial, QuadMesh, Vector2, type PerspectiveCamera, type Node, type Scene, type Vector3, type WebGPURenderer } from 'three/webgpu';
import { Fn, float, interleavedGradientNoise, Loop, pass, rtt, screenCoordinate, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { getSunOnScreen } from './sun-on-screen';

/** size of the two god ray images against the screen */
const RESOLUTION = 0.25;
const SAMPLES = 40;
/** share of the way to the sun that a ray is gathered along */
const REACH = 0.9;
/** weight of each further sample */
const DECAY = 0.95;
/** how close to the sun the sky has to be to cast rays; higher is closer */
const FOCUS = 9;

export interface GodRaysOptions {
  renderer: WebGPURenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** unit vector toward the sun; change it in place to move the sun */
  sunDirection: Vector3;
  strength?: number;
  /**
   * Share (0..1) of the sky that something without depth covers at a screen position (from the top left), such as
   * clouds. It casts no rays there.
   */
  cover?: (at: Node<'vec2'>) => Node<'float'>;
}

/**
 * God rays: what still shows of the sky around the sun, smeared away from it at a quarter of the screen size. While
 * the sun is out of view the scene is drawn directly and nothing extra is paid.
 *
 * `render` draws like `renderer.render(scene, camera)`, so further layers (a held weapon, an interface) can be drawn
 * over it in the usual way.
 */
export function createGodRays(options: GodRaysOptions) {
  const { renderer, scene, camera, sunDirection, strength = 2.5, cover } = options;
  const center = uniform(new Vector2(0.5, 0.5));
  const aspect = uniform(1);
  const amount = uniform(0);

  const scenePass = pass(scene, camera);
  const color = scenePass.getTextureNode('output');
  const depth = scenePass.getTextureNode('depth').r;
  const isSky = renderer.reversedDepthBuffer ? depth.lessThanEqual(0) : depth.greaterThanEqual(1);

  const offset = uv().sub(center).mul(vec2(aspect, 1));
  const nearSun = offset.dot(offset).mul(-FOCUS).exp();
  const open = cover ? float(isSky).mul(float(1).sub(cover(uv()))) : float(isSky);
  const mask = rtt(vec4(color.rgb.mul(open).mul(nearSun), 1), null, null, { resolutionScale: RESOLUTION });

  const gather = Fn(() => {
    const step = center.sub(uv()).mul(REACH / SAMPLES);
    // shifted by noise, so the few samples do not show as bands
    const at = uv().add(step.mul(interleavedGradientNoise(screenCoordinate))).toVar();
    const sum = vec3(0).toVar();
    const weight = float(1).toVar();
    Loop(SAMPLES, () => {
      sum.addAssign(mask.sample(at).rgb.mul(weight));
      at.addAssign(step);
      weight.mulAssign(DECAY);
    });
    return vec4(sum.div(SAMPLES), 1);
  });
  const rays = rtt(gather(), null, null, { resolutionScale: RESOLUTION });

  // a plain quad, not a render pipeline: tone mapping and whatever a game draws afterwards work as without god rays
  const material = new NodeMaterial();
  material.fragmentNode = vec4(color.rgb.add(rays.rgb.mul(amount)), 1);
  material.depthTest = false;
  material.depthWrite = false;
  const quad = new QuadMesh(material);

  let isWarm = false;
  return {
    /** draws the scene, with god rays while the sun is in or near the view */
    render(): void {
      camera.updateMatrixWorld();
      const sun = getSunOnScreen(camera, sunDirection);
      // the first frame always takes the long way, so its shaders do not stall the game later
      if (isWarm && sun.visibility === 0) {
        renderer.render(scene, camera);
        return;
      }
      isWarm = true;
      center.value.set(sun.x, sun.y);
      aspect.value = camera.aspect;
      amount.value = sun.visibility * strength;
      quad.render(renderer);
    },
    dispose(): void {
      material.dispose();
      scenePass.dispose();
      mask.dispose();
      rays.dispose();
    },
  };
}
