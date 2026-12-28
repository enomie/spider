/**
 * What is seen inside a translucent round or slender part: soft lobes and a winding gut, gathered along the view ray.
 * Computed in the space of a unit sphere or of a unit cylinder along y, so it needs no baked maps.
 */
import { type Node } from 'three/webgpu';
import { float, mix, mx_noise_float, smoothstep, vec2, vec3 } from 'three/tsl';

export type Vec3 = Node<'vec3'>;
type Float = Node<'float'>;

/** samples along the view ray through a body */
const STEPS = 10;
/** soft lobes reaching almost to the skin, a little to the rear; shares of the part, `cut` is the noise range that becomes a lobe */
const LOBES = { centre: [0, -0.03, -0.1], stretch: [1, 1.1, 0.95], frequency: [3.4, 4.2, 2.4], cut: [-0.15, 0.45], density: 2.2 };
/** a winding tube along the part, just under the back; `drop` is its height */
const GUT = { drop: 0.48, wind: 0.14, waves: 6, radius: 0.24, length: 0.8, density: 3.5 };
/** a thin part holds only one soft core along its axis */
const LEG_CORE = { radius: 0.8, density: 1.4, steps: 4 };

/** Length of the view ray from the surface through a unit sphere; with `axes` 0 on y it is a cylinder instead. */
function rayLength(origin: Vec3, ray: Vec3, axes: Vec3): Float {
  const from = origin.mul(axes);
  const along = ray.mul(axes);
  return from.dot(along).negate().mul(2).div(along.dot(along).max(1e-4)).clamp(0, 2.5);
}

/** How dense the lobes and the gut are at a place inside the part. Both fade out softly, so neither has an outline. */
function innardsAt(place: Vec3, axes: Vec3, isBody: boolean): { lobes: Float; gut: Float } {
  if (!isBody) {
    const core = smoothstep(float(LEG_CORE.radius), float(LEG_CORE.radius * 0.2), place.xz.length());
    return { lobes: float(0), gut: core.mul(LEG_CORE.density) };
  }
  const inPart = place.mul(axes);
  const reach = inPart.sub(vec3(...(LOBES.centre as [number, number, number]))).mul(vec3(...(LOBES.stretch as [number, number, number]))).length();
  const noise = mx_noise_float(place.mul(vec3(...(LOBES.frequency as [number, number, number]))));
  const lobes = smoothstep(float(LOBES.cut[0]!), float(LOBES.cut[1]!), noise).mul(smoothstep(float(1.02), float(0.72), reach));
  const course = vec2(place.z.mul(GUT.waves).sin().mul(GUT.wind), GUT.drop);
  const gut = smoothstep(float(GUT.radius), float(GUT.radius * 0.3), place.xy.sub(course).length()).mul(
    smoothstep(float(GUT.length), float(GUT.length * 0.5), place.z.abs()),
  );
  return { lobes: lobes.mul(LOBES.density), gut: gut.mul(GUT.density) };
}

export interface SeeThrough {
  /** where the ray enters the part */
  surface: Vec3;
  /** the view ray, in the same space */
  ray: Vec3;
  /** a body is a sphere with lobes and gut, anything else a slender cylinder with one core */
  isBody: boolean;
  lobeColor: Node<'color'>;
  gutColor: Node<'color'>;
}

/** how much still shines through, and the color of what lies in the way */
export function seeThrough({ surface, ray, isBody, lobeColor, gutColor }: SeeThrough): { clear: Float; innards: Vec3 } {
  const axes = isBody ? vec3(1, 1, 1) : vec3(1, 0, 1);
  const steps = isBody ? STEPS : LEG_CORE.steps;
  // front to back: what lies nearer hides what lies behind it, so the innards shift against each other
  const step = rayLength(surface, ray, axes).div(steps);
  let clear: Float = float(1);
  let innards: Vec3 = vec3(0, 0, 0);
  for (let i = 0; i < steps; i++) {
    const { lobes, gut } = innardsAt(surface.add(ray.mul(step.mul(i + 0.5))) as unknown as Vec3, axes, isBody);
    const density = lobes.add(gut);
    const hidden = clear.mul(density.mul(step).negate().exp().oneMinus());
    innards = innards.add((mix(lobeColor, gutColor, gut.div(density.max(1e-4))) as unknown as Vec3).mul(hidden));
    clear = clear.sub(hidden);
  }
  return { clear, innards };
}
