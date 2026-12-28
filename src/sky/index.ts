import { ACESFilmicToneMapping, Color, Vector2, Vector3 } from 'three/webgpu';
import { cameraPosition, float, max, mix, positionWorld, toneMapping, uniform } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { sunRays } from './sun-rays';

export { createGodRays, type GodRaysOptions } from './god-rays';
export { getSunDirection } from './sun-direction';
export { createSunDisc, type SunDiscOptions } from './sun-disc';

/** large enough to enclose the camera wherever a game takes it; the sky is always drawn at the far plane */
const SIZE = 100000;

export interface SkyOptions {
  /** unit vector toward the sun */
  sunDirection: Vector3;
  /** brightness of the sky after tone mapping */
  exposure?: number;
  /** size of the sun disc against the real sun */
  sunSize?: number;
  /** brightness of the flickering rays around the sun disc; 0 turns them off */
  rayStrength?: number;
  /** share of the sky covered by clouds */
  cloudCoverage?: number;
  cloudDensity?: number;
  cloudSpeed?: number;
  /** color of the haze at the horizon away from the sun */
  hazeColor?: number;
  /** color of the haze at the horizon below the sun */
  sunHazeColor?: number;
}

/**
 * Sky with sun disc and drifting clouds. `object` goes into the scene; `hazeColor` is the fog color that meets the
 * horizon. The tone mapping applies to the sky alone, so the colors of the game stay as they are.
 */
export function createSky(options: SkyOptions) {
  const {
    sunDirection, exposure = 0.2, sunSize = 2.5, rayStrength = 0.4, cloudCoverage = 0.45, cloudDensity = 0.45, cloudSpeed = 0.00003,
    hazeColor = 0xb9cbe0, sunHazeColor = 0xf0dcc0,
  } = options;
  const object = new SkyMesh();
  object.scale.setScalar(SIZE);
  object.frustumCulled = false;
  // after everything solid, so its costly shader only runs where the sky really shows
  object.renderOrder = Number.MAX_SAFE_INTEGER;
  object.sunPosition.value.copy(sunDirection);
  object.sunSize.value = sunSize;
  object.cloudCoverage.value = cloudCoverage;
  object.cloudDensity.value = cloudDensity;
  object.cloudSpeed.value = cloudSpeed;
  const material = object.material;
  const mapped = toneMapping(ACESFilmicToneMapping, float(exposure), material.colorNode!);
  // added after tone mapping, else the bright sky around the sun swallows them
  const rays = sunRays(sunDirection, sunSize, rayStrength);
  material.colorNode = mapped.add(rays.light);
  object.onBeforeRender = () => rays.update();

  const around = new Vector2(sunDirection.x, sunDirection.z).normalize();
  const view = positionWorld.sub(cameraPosition).xz.normalize();
  const towardSun = max(view.dot(uniform(around)), 0).pow(3);

  return {
    object,
    hazeColor: mix(uniform(new Color(hazeColor)), uniform(new Color(sunHazeColor)), towardSun),
    dispose(): void {
      object.removeFromParent();
      object.dispose();
    },
  };
}
