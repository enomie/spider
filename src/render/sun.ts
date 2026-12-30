import { DirectionalLight, Vector3, type PerspectiveCamera } from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { getSunDirection } from '../sky/sun-direction';

const COLOR = 0xfff4e0;
const INTENSITY = 3.2;
/** low enough to be seen in the sky when looking level; degrees */
const ELEVATION = 17;
/** ahead of the start view; degrees from +z toward +x */
const AZIMUTH = 0;
/** distance of the light from the followed point, meters */
const DISTANCE = 115;
export const SUN_DIRECTION = getSunDirection(ELEVATION, AZIMUTH);
const CASCADES = 3;
const SHADOW_MAP = 2048;
/** view depth that still gets shadows */
const SHADOW_DISTANCE = 90;
/** how far the finest cascade reaches behind the followed point */
const NEAR_REACH = 2;
/** end of the middle cascade, as a factor of the finest one */
const MIDDLE_REACH = 3;
/** how far toward the sun a caster may stand outside the view */
const LIGHT_MARGIN = 60;
/** smallest change of the finest cascade that rebuilds the splits */
const SPLIT_STEP = 0.5;

/**
 * Sun with cascaded shadows: the finest cascade ends just behind the followed point, so thin legs stay sharp at any
 * zoom, and coarser ones cover the rest of the view.
 */
export function createSun(camera: PerspectiveCamera, direction = SUN_DIRECTION) {
  const offset = direction.clone().multiplyScalar(DISTANCE);
  const light = new DirectionalLight(COLOR, INTENSITY);
  light.castShadow = true;
  light.position.copy(offset);
  const { shadow } = light;
  shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  shadow.camera.near = 1;
  shadow.camera.far = offset.length() + LIGHT_MARGIN * 3;
  shadow.bias = -0.00002;
  // small against the thinnest leg, else the shadow comes loose from the foot
  shadow.normalBias = 0.006;

  let near = 8;
  const cascades = new CSMShadowNode(light, {
    cascades: CASCADES,
    maxFar: SHADOW_DISTANCE,
    lightMargin: LIGHT_MARGIN,
    mode: 'custom',
    customSplitsCallback: (_count: number, _near: number, far: number, breaks: number[]) => {
      breaks.push(near / far, (near * MIDDLE_REACH) / far, 1);
    },
  });
  Object.assign(shadow, { shadowNode: cascades });

  return {
    light,
    follow(point: Vector3): void {
      light.target.position.copy(point);
      light.position.copy(point).add(offset);
      light.target.updateMatrixWorld();
      light.updateMatrixWorld();
      const wanted = Math.min(camera.position.distanceTo(point) + NEAR_REACH, SHADOW_DISTANCE / MIDDLE_REACH - 1);
      if (Math.abs(wanted - near) < SPLIT_STEP) return;
      near = wanted;
      cascades.updateFrustums();
    },
    /** call when the camera's aspect or lens changed */
    resize: (): void => cascades.updateFrustums(),
  };
}
