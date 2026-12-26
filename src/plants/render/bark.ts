import { Color, type Material } from 'three';

const BARK_DARK = new Color(0x3b2a1c);
const BARK_LIGHT = new Color(0x8a6c4c);
/** ridges around a stem per unit of its radius, their fewest and most, and how often they break per unit of length */
const RIDGES_PER_RADIUS = 45;
const MIN_RIDGES = 2.5;
const MAX_RIDGES = 9;
const BREAKS = 14;
/** depth of the furrows in world units */
const RELIEF = 0.012;

const vec3 = (color: Color): string => `vec3(${color.r.toFixed(4)}, ${color.g.toFixed(4)}, ${color.b.toFixed(4)})`;

const VERTEX_HEAD = `
attribute float wood;
varying float vWood;
varying vec3 vBark;`;

/** ring coordinates make the pattern seamless around the stem and stretched along it */
const VERTEX_BODY = `
vWood = wood;
float barkAngle = atan(position.x, position.z);
float ridges = clamp(length(instanceMatrix[0].xyz) * ${RIDGES_PER_RADIUS.toFixed(1)}, ${MIN_RIDGES.toFixed(1)},
  ${MAX_RIDGES.toFixed(1)});
vBark = vec3(cos(barkAngle) * ridges, sin(barkAngle) * ridges,
  position.y * length(instanceMatrix[1].xyz) * ${BREAKS.toFixed(1)} + instanceMatrix[3].y * ${BREAKS.toFixed(1)});`;

const FRAGMENT_HEAD = `
varying float vWood;
varying vec3 vBark;
float barkHash(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}
float barkNoise(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(barkHash(cell), barkHash(cell + vec3(1, 0, 0)), f.x),
      mix(barkHash(cell + vec3(0, 1, 0)), barkHash(cell + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(barkHash(cell + vec3(0, 0, 1)), barkHash(cell + vec3(1, 0, 1)), f.x),
      mix(barkHash(cell + vec3(0, 1, 1)), barkHash(cell + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

const FRAGMENT_COLOR = `
float barkHeight = smoothstep(0.25, 0.75, 0.7 * barkNoise(vBark) + 0.3 * barkNoise(vBark * 2.7));
diffuseColor.rgb = mix(diffuseColor.rgb, mix(${vec3(BARK_DARK)}, ${vec3(BARK_LIGHT)}, barkHeight), vWood);`;

/** tilts the normal by the slope of the furrows, seen on screen */
const FRAGMENT_NORMAL = `
{
  float relief = barkHeight * vWood * ${RELIEF.toFixed(4)};
  vec3 stepX = dFdx(-vViewPosition);
  vec3 stepY = dFdy(-vViewPosition);
  vec3 acrossX = cross(stepY, normal);
  vec3 acrossY = cross(normal, stepX);
  float area = dot(stepX, acrossX);
  vec3 slope = sign(area) * (dFdx(relief) * acrossX + dFdy(relief) * acrossY);
  normal = normalize(abs(area) * normal - slope);
}`;

/**
 * Patches a material of instanced plant parts: every instance turns to bark by its `wood` attribute, and with
 * `isTapered` narrows toward its top by its `taper` attribute.
 */
export function withPlantShader<M extends Material>(material: M, { isTapered = false, hasBark = false }): M {
  material.onBeforeCompile = (shader) => {
    let vertex = shader.vertexShader;
    let body = '#include <begin_vertex>';
    if (isTapered) {
      vertex = `attribute float taper;\n${vertex}`;
      body += '\ntransformed.xz *= mix(1.0, taper, position.y);';
    }
    if (hasBark) {
      vertex = `${VERTEX_HEAD}\n${vertex}`;
      body += VERTEX_BODY;
      shader.fragmentShader = `${FRAGMENT_HEAD}\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', `#include <color_fragment>${FRAGMENT_COLOR}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${FRAGMENT_NORMAL}`);
    }
    shader.vertexShader = vertex.replace('#include <begin_vertex>', body);
  };
  material.customProgramCacheKey = () => `plant:${isTapered}:${hasBark}`;
  return material;
}
