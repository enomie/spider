import { Color, DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, LinearSRGBColorSpace, SRGBColorSpace, Vector3 } from 'three/webgpu';

export const SKY_COLOR = 0x9cc4ea;
const ZENITH_COLOR = 0x4a7fc4;
const HORIZON_COLOR = 0xf4f7fb;
const GROUND_COLOR = 0x3a3428;
const WIDTH = 64;
const HEIGHT = 32;

/** Environment map painted from the sky colors: ground below, bright horizon, deeper blue above. */
export function createEnvironmentMap(): DataTexture {
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  const horizon = new Color(HORIZON_COLOR);
  const zenith = new Color(ZENITH_COLOR);
  const ground = new Color(GROUND_COLOR);
  const color = new Color();
  for (let row = 0; row < HEIGHT; row++) {
    // -1 straight down, 1 straight up
    const height = ((row + 0.5) / HEIGHT) * 2 - 1;
    if (height < 0) color.copy(ground);
    else color.copy(horizon).lerp(zenith, Math.sqrt(height));
    color.convertLinearToSRGB();
    for (let column = 0; column < WIDTH; column++) {
      data.set([color.r * 255, color.g * 255, color.b * 255, 255], (row * WIDTH + column) * 4);
    }
  }
  const texture = new DataTexture(data, WIDTH, HEIGHT);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** fine enough that the sun stays a small round spot after the renderer has filtered the map */
const EYE_WIDTH = 512;
const EYE_HEIGHT = 256;
/** radius of the sun on the eyes, far larger than the real one: a true mirror image would be smaller than a pixel */
const SUN_RADIUS = 0.14;
/** high, because a dark eye reflects only a few percent */
const SUN_BRIGHTNESS = 40;

/** The environment map of the eyes: the sky with the sun in it, so their highlight moves like a real reflection. */
export function createEyeEnvironmentMap(sunDirection: Vector3): DataTexture {
  const data = new Uint16Array(EYE_WIDTH * EYE_HEIGHT * 4);
  const horizon = new Color(HORIZON_COLOR);
  const zenith = new Color(ZENITH_COLOR);
  const ground = new Color(GROUND_COLOR);
  const color = new Color();
  const toward = new Vector3();
  for (let row = 0; row < EYE_HEIGHT; row++) {
    const v = (row + 0.5) / EYE_HEIGHT;
    const height = v * 2 - 1;
    const elevation = (v - 0.5) * Math.PI;
    for (let column = 0; column < EYE_WIDTH; column++) {
      const around = ((column + 0.5) / EYE_WIDTH - 0.5) * 2 * Math.PI;
      toward.set(Math.cos(elevation) * Math.cos(around), Math.sin(elevation), Math.cos(elevation) * Math.sin(around));
      if (height < 0) color.copy(ground);
      else color.copy(horizon).lerp(zenith, Math.sqrt(height));
      const isSun = toward.angleTo(sunDirection) < SUN_RADIUS;
      const rgb = isSun ? [SUN_BRIGHTNESS, SUN_BRIGHTNESS, SUN_BRIGHTNESS] : [color.r, color.g, color.b];
      data.set([...rgb, 1].map((value) => DataUtils.toHalfFloat(value)), (row * EYE_WIDTH + column) * 4);
    }
  }
  const texture = new DataTexture(data, EYE_WIDTH, EYE_HEIGHT);
  texture.type = HalfFloatType;
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = LinearSRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
