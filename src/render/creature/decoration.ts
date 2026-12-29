/** Drawing and light effects computed in the shader, on top of any skin. */
import { Vector3, Color, type Node } from 'three/webgpu';
import {
  atan,
  cameraViewMatrix,
  float,
  max,
  mix,
  modelNormalMatrix,
  modelScale,
  mx_noise_float,
  mx_noise_vec3,
  normalView,
  positionGeometry,
  positionView,
  positionViewDirection,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import type { Marking, MottlingDefinition, Skin, TranslucencyDefinition } from '../../shared/creature-definition';
import { TERGITES } from './body-shapes';

/** which way the part's geometry points along the creature: bodies along z, segments along y */
export type PartShape = 'body' | 'segment';

export interface Decoration {
  marking?: Marking | undefined;
  /** of the creature; left out = chosen by the skin */
  markColor?: number | undefined;
  bandSpacing?: number | undefined;
  /** size of the creature: every length in meters below grows with it; left out = 1 */
  scale?: number | undefined;
  shape: PartShape;
  /** a body node with a dark rear edge, so overlapping plates read apart */
  hasRim?: boolean | undefined;
  mottling?: MottlingDefinition | undefined;
  translucency?: TranslucencyDefinition | undefined;
  /** color the outer end of a pointed part takes */
  tipColor?: number | undefined;
  /** strength of the backlight; thin parts only */
  backlight?: number | undefined;
}

/** light marking color; glossy skins get amber, the others cream */
const MARK_COLOR = { gloss: 0xc8861e, other: 0xd8ccb4 };
/** bands: distance from ring to ring and share of it that is light; meters */
const BAND = { period: 0.11, share: 0.38 };
/** half width of the back stripe, meters */
const STRIPE_HALF_WIDTH = 0.04;
/** three stripes: half widths of the middle and the side ones, and how far out the side ones run; meters */
const STRIPES = { middle: 0.012, side: 0.01, offset: 0.055 };
/** abdomen of a wolf spider: a pale heart stripe, then pale angles pointing forward; shares of the part */
const CHEVRONS = { heart: 0.13, width: 0.6, period: 0.32, share: 0.4, slant: 0.55 };
/** pale triangles along the sides: height of their base and tip, and how many per half length */
const FLANKS = { from: -0.45, rise: 0.55, count: 2.5 };
/** dark crown of a head, from this height of the part upward */
const CAP_FROM = 0.52;
/** segment rings of a gaster: distance in shares of the part, share that is light, and pale specks for short hairs */
const TERGITE_LOOK = { color: 0x8a6a48, speckFrequency: 90, speck: 0.55 };
/**
 * grooves between sheets: half width and depth in meters; heights and lengths as shares of the part. A segment carries a
 * collar of two grooves toward its upper joint, clear of the foot. `shade` is how much groove color collects inside.
 */
const SEAMS = { halfWidth: 0.008, depth: 0.004, belt: -0.18, hatch: 0.45, collar: [-0.26, -0.04], color: 0x101010, shade: 0.35 };
/** domed rivets between the grooves of a collar and above the belt: radius and height in meters, and how many around */
const RIVETS = { radius: 0.009, height: 0.005, aroundSegment: 8, aroundBody: 24, aboveBelt: 0.035 };
/** dark rear edge of a plate: where it starts and is full, as shares of half the length, and how dark it gets */
const RIM = { from: -0.5, to: -0.75, shade: 0.3 };
/** granules: cells per meter and how far they tip the normal */
const GRANULES = { frequency: 150, depth: 0.45 };
/** blotches of mottled coats, per meter, and how far each tone reaches */
const MOTTLE = { coarse: 11, fine: 38, dark: 0.65, light: 0.5, flank: 0.6, belly: 0.45, ring: 20, ringDark: 0.92 };
/** ragged edge of markings, meters */
const EDGE = { size: 0.012, frequency: 40 };
/** `ambient` is the faint glow at the edges from every direction, as a share of the glow against the sun */
const BACKLIGHT = { color: 0xff7a30, strength: 0.5, ambient: 0.08 };

/** Identifies parts that may share a material. */
export const decorationKey = ({ marking, shape, backlight, hasRim, tipColor }: Decoration): string =>
  `${marking ?? ''}/${shape}/${backlight ?? ''}/${hasRim ? 'rim' : ''}/${tipColor ?? ''}`;

/** The base color with marking and rim drawn on it. */
export function markedColor(
  color: number,
  skin: Skin,
  decoration: Decoration,
  /** the surface in meters; instanced parts know their size only per instance */
  measured: Node<'vec3'> = positionGeometry.mul(modelScale),
): Node<'vec3'> {
  let drawn = drawnColor(color, skin, decoration, measured);
  if (decoration.tipColor !== undefined) {
    const toward = smoothstep(float(0.52), float(0.9), positionGeometry.y);
    drawn = mix(drawn, uniform(new Color(decoration.tipColor)), toward) as unknown as Node<'vec3'>;
  }
  if (!decoration.hasRim) return drawn;
  const edge = smoothstep(float(-RIM.from), float(-RIM.to), positionGeometry.z.negate());
  return drawn.mul(mix(float(1), float(RIM.shade), edge)) as unknown as Node<'vec3'>;
}

/**
 * The relief of sheet metal: `share` is 1 at the bottom of a groove, `slope` the rise of the surface per meter in the
 * space of the part. Computed from the geometry, not from the screen, so it stays smooth up close.
 */
function seamRelief(shape: PartShape, scale: number): { share: Node<'float'>; slope: Node<'vec3'> } {
  const unit = positionGeometry;
  const place = unit.mul(modelScale).div(scale);
  // never thinner than a pixel and a half, so far grooves do not flicker
  const width = max(float(SEAMS.halfWidth), positionView.fwidth().length().div(scale));
  let share: Node<'float'> = float(0);
  let slope: Node<'vec3'> = vec3(0, 0, 0);
  const groove = (offset: Node<'float'>, axis: Node<'vec3'>, isThere: Node<'float'>): void => {
    const t = offset.abs().div(width).min(1);
    share = max(share, smoothstep(float(0), float(1), t).oneMinus().mul(isThere));
    const rise = t.mul(t.oneMinus()).mul(6 * SEAMS.depth).div(width);
    slope = slope.add(axis.mul(offset.sign().mul(rise).mul(isThere)));
  };
  // `count` rivets around the axis across the plane of `a` and `b`; `along` is the distance from their row
  const rivets = (
    a: Node<'float'>,
    b: Node<'float'>,
    along: Node<'float'>,
    count: number,
    around: (x: Node<'float'>, z: Node<'float'>) => Node<'vec3'>,
    axis: Node<'vec3'>,
  ): void => {
    const step = (2 * Math.PI) / count;
    const angle = atan(a, b);
    const off = angle.div(step).fract().sub(0.5).mul(step);
    const radius = a.mul(a).add(b.mul(b)).sqrt();
    const sideways = off.mul(radius);
    const q = sideways.mul(sideways).add(along.mul(along)).div(RIVETS.radius ** 2);
    const fall = q.oneMinus().max(0).mul((-4 * RIVETS.height) / RIVETS.radius ** 2);
    const tangent = around(angle.cos(), angle.sin().negate());
    slope = slope.add(tangent.mul(sideways).add(axis.mul(along)).mul(fall));
  };
  if (shape === 'body') {
    const isUpper = unit.y.greaterThan(SEAMS.belt).select(float(1), float(0));
    const fromBelt = unit.y.sub(SEAMS.belt).mul(modelScale.y).div(scale);
    groove(fromBelt, vec3(0, 1, 0), float(1));
    groove(place.x, vec3(1, 0, 0), isUpper);
    groove(unit.z.abs().sub(SEAMS.hatch).mul(modelScale.z).div(scale), vec3(0, 0, 1).mul(unit.z.sign()), isUpper);
    rivets(place.x, place.z, fromBelt.sub(RIVETS.aboveBelt), RIVETS.aroundBody, (x, z) => vec3(x, 0, z), vec3(0, 1, 0));
  } else {
    const [from, to] = SEAMS.collar as [number, number];
    for (const at of [from, to]) groove(unit.y.sub(at).mul(modelScale.y).div(scale), vec3(0, 1, 0), float(1));
    const fromMiddle = unit.y.sub((from + to) / 2).mul(modelScale.y).div(scale);
    rivets(place.x, place.z, fromMiddle, RIVETS.aroundSegment, (x, z) => vec3(x, 0, z), vec3(0, 1, 0));
  }
  return { share, slope };
}

/** The normal with the relief of a marking pressed into it; null for a marking that is only paint. */
export function reliefNormal(
  normal: Node<'vec3'>,
  { marking, shape, scale = 1 }: Decoration,
  measured: Node<'vec3'> = positionGeometry.mul(modelScale),
): Node<'vec3'> | null {
  if (marking === 'granules') {
    const tip = mx_noise_vec3(measured.div(scale).mul(GRANULES.frequency)).mul(GRANULES.depth);
    return normal.add(tip).normalize() as unknown as Node<'vec3'>;
  }
  if (marking !== 'seams') return null;
  // the slope is per meter: undo the scale the normal matrix divides by, then keep what lies along the surface
  const slope = cameraViewMatrix.mul(vec4(modelNormalMatrix.mul(seamRelief(shape, scale).slope.mul(modelScale)), 0)).xyz;
  return normal.sub(slope.sub(normal.mul(slope.dot(normal)))).normalize() as unknown as Node<'vec3'>;
}

/** The marking is measured in meters, so it fits parts of any scale. */
function drawnColor(
  color: number,
  skin: Skin,
  { marking, shape, markColor, bandSpacing = 1, scale = 1 }: Decoration,
  measured: Node<'vec3'>,
): Node<'vec3'> {
  const base = uniform(new Color(color));
  if (!marking) return base as unknown as Node<'vec3'>;
  const place = measured.div(scale);
  const ragged = mx_noise_float(place.mul(EDGE.frequency)).mul(EDGE.size);
  const isAbove = positionGeometry.y.greaterThan(0);
  const across = place.x.add(ragged).abs();
  const rings = (shape === 'body' ? place.z : place.y).add(ragged).div(BAND.period * bandSpacing).fract();
  const unit = positionGeometry;
  if (marking === 'cap') {
    const crown = smoothstep(float(CAP_FROM - 0.12), float(CAP_FROM + 0.12), unit.y.add(ragged.mul(8)));
    return mix(base, uniform(new Color(markColor ?? MARK_COLOR.other)), crown) as unknown as Node<'vec3'>;
  }
  if (marking === 'tergites') {
    const ring = unit.z.add(unit.y.abs().mul(TERGITES.lean)).div(TERGITES.period).fract().lessThan(TERGITES.share);
    const speck = mx_noise_float(place.mul(TERGITE_LOOK.speckFrequency)).greaterThan(TERGITE_LOOK.speck);
    const pale = ring.and(unit.z.lessThan(0.5)).or(speck).select(float(0.6), float(0));
    return mix(base, uniform(new Color(TERGITE_LOOK.color)), pale) as unknown as Node<'vec3'>;
  }
  if (marking === 'granules') return base as unknown as Node<'vec3'>;
  if (marking === 'seams') {
    const color2 = uniform(new Color(markColor ?? SEAMS.color));
    return mix(base, color2, seamRelief(shape, scale).share.mul(SEAMS.shade)) as unknown as Node<'vec3'>;
  }
  if (marking === 'flanks') {
    const tooth = unit.z.mul(FLANKS.count).fract().sub(0.5).abs().mul(2).oneMinus();
    const isTooth = unit.y.greaterThan(FLANKS.from).and(unit.y.lessThan(tooth.mul(FLANKS.rise).add(FLANKS.from))).and(unit.x.abs().greaterThan(0.5));
    return mix(base, uniform(new Color(markColor ?? MARK_COLOR.other)), isTooth.select(float(1), float(0))) as unknown as Node<'vec3'>;
  }
  const angles = unit.z.add(unit.x.abs().mul(CHEVRONS.slant)).add(ragged.mul(4)).div(CHEVRONS.period).fract();
  const drawn = {
    chevrons: across
      .lessThan(STRIPE_HALF_WIDTH * 0.6)
      .and(unit.z.greaterThan(0.2))
      .or(angles.lessThan(CHEVRONS.share).and(unit.x.abs().lessThan(CHEVRONS.width)).and(unit.z.lessThan(0.2)))
      .and(isAbove),
    bands: rings.lessThan(BAND.share),
    stripe: across.lessThan(STRIPE_HALF_WIDTH).and(isAbove),
    stripes: across.lessThan(STRIPES.middle).or(across.sub(STRIPES.offset).abs().lessThan(STRIPES.side)).and(isAbove),
  }[marking];
  const mask = drawn.select(float(1), float(0));
  const light = uniform(new Color(markColor ?? (skin === 'gloss' ? MARK_COLOR.gloss : MARK_COLOR.other)));
  return mix(base, light, mask) as unknown as Node<'vec3'>;
}

/**
 * Breaks a color up into blotches of two sizes, with darker flanks, a paler belly and uneven rings on the legs.
 * Fixed to the part, so it does not swim.
 */
export function mottledColor(
  base: Node<'vec3'>,
  { mottling, shape, scale = 1 }: Decoration,
  /** the surface in meters; instanced parts know their size only per instance */
  measured: Node<'vec3'> = positionGeometry.mul(modelScale),
): Node<'vec3'> {
  if (!mottling) return base;
  const place = measured.div(scale);
  const dark = uniform(new Color(mottling.dark));
  const light = uniform(new Color(mottling.light));
  const coarse = mx_noise_float(place.mul(MOTTLE.coarse));
  const fine = mx_noise_float(place.mul(MOTTLE.fine));
  const blotches = coarse.add(fine.mul(0.6));
  let color = mix(base, dark, smoothstep(float(0.05), float(0.55), blotches.negate()).mul(MOTTLE.dark));
  color = mix(color, light, smoothstep(float(0.2), float(0.7), blotches).mul(MOTTLE.light));
  if (shape === 'body') {
    const flank = smoothstep(float(0.3), float(0.6), positionGeometry.x.abs().add(fine.mul(0.15))).mul(
      smoothstep(float(-0.35), float(0.05), positionGeometry.y),
    );
    color = mix(color, dark, flank.mul(smoothstep(float(0.95), float(0.7), positionGeometry.x.abs())).mul(MOTTLE.flank));
    color = mix(color, light, smoothstep(float(-0.1), float(-0.7), positionGeometry.y).mul(MOTTLE.belly));
  } else {
    const ring = mx_noise_float(vec3(place.y.mul(MOTTLE.ring), place.x.mul(8), 0.5));
    color = mix(color, dark, smoothstep(float(-0.05), float(0.2), ring).mul(MOTTLE.ringDark * (mottling.rings ?? 1)));
  }
  return color as unknown as Node<'vec3'>;
}

/** black stripes of a coat: how far apart they repeat, meters, and the share they cover */
const COAT_STRIPES = { spacing: 0.17, share: 0.32, color: 0x1d1712 };

/**
 * `base` with the stripes of a coat, measured in the bind pose so they do not swim. `kind` is 0 for none, 1 for bands
 * over the trunk, 2 for rings around limbs.
 */
export function stripedColor(base: Node<'vec3'>, kind: Node<'float'>): Node<'vec3'> {
  const place = positionGeometry;
  const ragged = mx_noise_float(place.mul(EDGE.frequency)).mul(EDGE.size);
  const bands = place.z.add(place.y.mul(18).sin().mul(0.03));
  const rings = place.y.add(place.z.mul(0.3));
  const along = kind.greaterThan(1.5).select(rings, bands).add(ragged);
  const isStripe = along.div(COAT_STRIPES.spacing).fract().lessThan(COAT_STRIPES.share).and(kind.greaterThan(0.5));
  return mix(base, uniform(new Color(COAT_STRIPES.color)), isStripe.select(float(1), float(0))) as unknown as Node<'vec3'>;
}

/** Light coming through a thin part: faint from the sky, strong against the sun, strongest at its edges. */
export function backlightGlow(sunDirection: Vector3, strength: number, color: number = BACKLIGHT.color): Node<'vec3'> {
  const sun = cameraViewMatrix.mul(vec4(uniform(sunDirection), 0)).xyz.normalize();
  const against = positionViewDirection.negate().dot(sun).max(0).pow(3);
  const rim = normalView.dot(positionViewDirection).abs().oneMinus();
  const glow = against.mul(rim.add(0.25)).add(rim.mul(BACKLIGHT.ambient));
  return uniform(new Color(color)).mul(glow.mul(BACKLIGHT.strength * strength)) as unknown as Node<'vec3'>;
}
