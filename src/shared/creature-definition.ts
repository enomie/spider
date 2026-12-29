/** Plain data describing a creature. Lengths in meters, angles in degrees. Body space: +z forward, +y up, +x left. */
export type JointAxis = 'yaw' | 'pitch';

/** how a body part looks */
export const SKINS = ['chitin', 'gloss', 'velvet', 'fur', 'translucent', 'lacquer', 'satin', 'enamel', 'metal'] as const;
export type Skin = (typeof SKINS)[number];

/** light drawing on a body part */
export const MARKINGS = ['bands', 'stripe', 'stripes', 'chevrons', 'cap', 'tergites', 'seams', 'granules', 'flanks'] as const;
export type Marking = (typeof MARKINGS)[number];

/** looks of a body node other than an ellipsoid */
export const BODY_SHAPES = ['head', 'thorax', 'scale', 'gaster', 'dome', 'pod', 'plate', 'shield', 'turret', 'carapace', 'crest'] as const;
export type BodyShape = (typeof BODY_SHAPES)[number];

export interface JointDefinition {
  /** yaw turns around the body up axis, pitch lifts (positive) or lowers the segment and all that follow */
  axis: JointAxis;
  min: number;
  max: number;
  rest: number;
}

export interface SegmentDefinition {
  length: number;
  /** radius at the joint; the segment tapers to the thickness of the next one */
  thickness: number;
  /** how much thicker the segment looks in the middle, share of its thickness; left out = none */
  swell?: number;
  /** share by which the cross-section is narrower from side to side, 0..1; left out = round */
  flatness?: number;
  /** joint at the start of the segment */
  joint: JointDefinition;
}

export interface LegPairDefinition {
  /** index into `body` */
  bodyNode: number;
  /** mount point of the left leg relative to its body node; the right leg is mirrored */
  mount: readonly [number, number, number];
  /** direction of the leg seen from above: 0 = forward, 90 = sideways */
  heading: number;
  reach: number;
  /** wave bodies only: gait phase of the left and the right leg, 0..1; all others follow `legPhase` */
  phase?: readonly [number, number];
  segments: readonly SegmentDefinition[];
  /** radius at the outer end of the last segment; left out = a share of that segment */
  tipThickness?: number;
  /** left out = chitin */
  skin?: Skin;
  marking?: Marking;
  /** two small claws drawn at the foot */
  hasClaws?: boolean;
  /** a dark cushion drawn at the foot */
  hasPads?: boolean;
}

export interface FingerDefinition {
  /** length and width in thicknesses of the end of the hand; width stays below 0.6 */
  length: number;
  width: number;
  /** open up and down instead of side to side */
  isUpright?: boolean;
  /** 0xrrggbb toward the points; left out = one color */
  tipColor?: number;
  hasTeeth?: boolean;
}

/** A chain that does not touch the ground, such as a pincer or a tail. */
export interface AppendageDefinition {
  /** decides how the end is drawn */
  tip: 'pincer' | 'stinger' | 'palp' | 'fang' | 'antenna' | 'forcipule' | 'mandible' | 'blade' | 'eye';
  /** index into `body` */
  bodyNode: number;
  /** relative to its body node; of a mirrored appendage, the left one */
  mount: readonly [number, number, number];
  /** 0 = forward, 180 = backward */
  heading: number;
  isMirrored: boolean;
  /** degrees the whole chain swings around its rest pose */
  sway: number;
  /** degrees of short, quick flicks of the outer joints, now and then */
  twitch?: number;
  /** degrees the first pitch joint rises while the creature charges */
  chargeLift?: number;
  /** degrees the first yaw joint turns outward while the creature charges */
  chargeSpread?: number;
  /** degrees the whole chain tips up and the first yaw joint turns outward while something close is threatened */
  threatLift?: number;
  threatSpread?: number;
  /** form of the two points of a pincer; left out = long thin ones side by side */
  fingers?: FingerDefinition;
  segments: readonly SegmentDefinition[];
  /** radius at the outer end of the last segment; left out = a share of that segment */
  tipThickness?: number;
  /** left out = chitin */
  skin?: Skin;
  marking?: Marking;
  /** 0xrrggbb; left out = the color of the legs */
  color?: number;
}

/** length of a finger or stinger point, in thicknesses of the last segment */
export const TIP_LENGTH = { pincer: 4.2, stinger: 3.4, fang: 2, forcipule: 3, mandible: 2.4, blade: 9 } as const;

/** tip thickness of a chain that names none, as a share of its last segment */
const TIP_SHARE = 0.5;

/** Radius at every node of a chain, one more than it has segments: each segment tapers from one to the next. */
export function nodeThicknesses({ segments, tipThickness }: { segments: readonly SegmentDefinition[]; tipThickness?: number }): number[] {
  const thicknesses = segments.map(({ thickness }) => thickness);
  return [...thicknesses, tipThickness ?? (thicknesses.at(-1) ?? 0) * TIP_SHARE];
}

/** An eye on the front of the lead body node. */
export interface EyeDefinition {
  /** place seen from the front, as shares of the node's half width and half height; positive x is left */
  at: readonly [number, number];
  radius: number;
  /** width, height and depth as factors of the radius; left out = a ball */
  stretch?: readonly [number, number, number];
}

export interface BodyNodeDefinition {
  /** width, height, length */
  size: readonly [number, number, number];
  /** distance behind the previous body node, 0 for the lead */
  spacing: number;
  /** degrees this node may bend against the one before; left out or 0 = rigid */
  bend?: number;
  /** meters a rigid node is carried above the line of the body; legs mounted on it reach from there */
  rise?: number;
  /** degrees the front of a rigid node is pitched up */
  slope?: number;
  /** left out = an ellipsoid */
  shape?: BodyShape;
  /** 0xrrggbb; left out = the body color of the creature */
  color?: number;
  /** left out = chitin */
  skin?: Skin;
  marking?: Marking;
  /** a plain piece closes the gap to the node ahead */
  hasCoupling?: boolean;
}

export interface GaitDefinition {
  /** neighboring legs swing in waves that overlap, as those of a centipede or a gallop do */
  isOverlapping?: boolean;
  /** share of the cycle a foot is in the air, at most half */
  swingFraction: number;
  /** longest distance the body may travel over a planted foot; faster movement raises the cadence */
  maxStride: number;
  stepHeight: number;
  /** both at sprint speed: longer, higher steps, so swings stay visible */
  sprintStride: number;
  sprintStepHeight: number;
  /** cycles per second at slow speed */
  minCadence: number;
}

export interface MovementDefinition {
  /** degrees between heading and travel, 90 = sideways; left out = forward; only for rigid bodies */
  travelAngle?: number;
  /** meters per second */
  speed: number;
  sprintSpeed: number;
  /** meters per second squared */
  acceleration: number;
  /** degrees per second */
  turnRate: number;
  /** fastest take-off of a jump, meters per second */
  jumpSpeed: number;
  sprintJumpSpeed: number;
  /** seconds of charging until a jump has full power */
  chargeTime: number;
}

/** colors as 0xrrggbb; appendages have the color of the legs */
export interface ColorDefinition {
  body: number;
  legs: number;
  /** left out = the color of the legs */
  joints?: number;
  marking: number;
}

export interface TranslucencyDefinition {
  /** 0..1: share of the creature's own color in the tissue */
  pigment: number;
  /** 0..1: how sharply and strongly the surface reflects */
  luster: number;
  /** colors as 0xrrggbb of the tissue, the innards and the light coming through; left out = warm amber */
  tissue?: number;
  innards?: number;
  light?: number;
}

/** colors as 0xrrggbb that the own color is mottled with, on every skin */
export interface MottlingDefinition {
  dark: number;
  light: number;
  /** strength of the dark rings on the legs, 0..1; left out = 1 */
  rings?: number;
}

/** angles of a wing, degrees */
export interface WingPose {
  /** how far the wing points backward from straight out */
  sweep: number;
  /** how far it points above level */
  raise: number;
  /** turn about the leading edge, positive lifts the rear edge */
  twist: number;
  /** of the joints after the mount, backward in the plane of the wing; left out = straight */
  bends?: readonly number[];
}

/** a point of the membrane: on leading edge segment, share 0..1 along it, meters behind it */
export type WingPoint = readonly [segment: number, share: number, back: number];

/** A wing and its mirror image. */
export interface WingDefinition {
  /** index into `body` */
  bodyNode: number;
  /** of the left wing, relative to its body node */
  mount: readonly [number, number, number];
  /** leading edge from the mount outward */
  segments: readonly { length: number; thickness: number }[];
  /** rear part of the outline, from the tip back toward the mount */
  outline: readonly WingPoint[];
  /** lines in the membrane, each from point to point; joints of the leading edge count first, then the outline */
  veins: readonly (readonly number[])[];
  poses: { folded: WingPose; spread: WingPose; up: WingPose; down: WingPose };
  /** place in the wingbeat, 0..1 */
  phase?: number;
  /** follows the wing defined before it as one surface */
  isCoupled?: boolean;
  /** 0xrrggbb of membrane and veins */
  color?: number;
}

/** A hard cover over a folded wing, and its mirror image. Closed it lies along the back. */
export interface WingCaseDefinition {
  /** index into `body` */
  bodyNode: number;
  /** front inner corner of the left case, relative to its body node */
  mount: readonly [number, number, number];
  /** width, height of the dome, length backward */
  size: readonly [number, number, number];
  /** degrees it swings when open: rear outward, rear up, outer edge up */
  open: { yaw: number; pitch: number; roll: number };
  color?: number;
}

export interface WingbeatDefinition {
  /** beats per second */
  rate: number;
  /** seconds to open the wings, and to run the wingbeat up to full rate: together the flight preparation */
  unfoldTime: number;
  spinUpTime: number;
  /** seconds of pumping before anything opens, and to open the wing cases; left out = none */
  pumpTime?: number;
  caseTime?: number;
}

/** limits of moving through the air: meters and degrees per second */
export interface FlyingDefinition {
  speed: number;
  sprintSpeed: number;
  /** meters per second squared */
  acceleration: number;
  turnRate: number;
  /** looks where it is told to and flies sideways and backwards, instead of turning to where it flies */
  holdsHeading?: boolean;
  /** holds its wings still now and then at speed, and coasts when not steered */
  canGlide?: boolean;
  /** 0..1, how hard it comes down from flight; left out = gently */
  landingImpact?: number;
}

export interface CreatureDefinition {
  /** i18n key suffix */
  id: string;
  stanceHeight: number;
  /** size factor the lengths were resized by, for tolerances and surface detail; left out = 1 */
  scale?: number;
  body: readonly BodyNodeDefinition[];
  legs: readonly LegPairDefinition[];
  appendages?: readonly AppendageDefinition[];
  wings?: readonly WingDefinition[];
  wingCases?: readonly WingCaseDefinition[];
  /** needed with wings */
  wingbeat?: WingbeatDefinition;
  /** needed with wings */
  flying?: FlyingDefinition;
  /** its pose goes through the resolver, so no part of it gets into the world; so far only on the trial animal */
  isSolid?: boolean;
  eyes?: readonly EyeDefinition[];
  /** of every joint; left out = the skin of its leg or appendage */
  jointSkin?: Skin;
  /** radius of the joint balls in thicknesses; left out = 1, as thick as the leg */
  jointSize?: number;
  /** 0xrrggbb of the gem in faceted glass eyes; left out = dark wet eyes */
  eyeGlass?: number;
  /** 0xrrggbb of eyes that are glowing balls one can look into, like the fruits of a tree */
  eyeOrb?: number;
  /** eyes are lenses of dark coated glass */
  hasLenses?: boolean;
  /** light shining through every part, as a factor; left out = only thin parts, at 1 */
  backlight?: number;
  /** left out = the colors of the renderer */
  colors?: ColorDefinition;
  /** look of translucent skin; left out = the default of the renderer */
  translucency?: TranslucencyDefinition;
  /** uneven coloring of fur and velvet; left out = one color */
  mottling?: MottlingDefinition;
  /** distance between bands as a factor; left out = 1 */
  bandSpacing?: number;
  gait: GaitDefinition;
  movement: MovementDefinition;
}

/** The definition with one skin on every body part. */
export function withSkin(definition: CreatureDefinition, skin: Skin): CreatureDefinition {
  const dress = <T extends object>(parts: readonly T[]) => parts.map((part) => ({ ...part, skin }));
  const { body, legs, appendages } = definition;
  return { ...definition, body: dress(body), legs: dress(legs), ...(appendages && { appendages: dress(appendages) }) };
}

/** The definition with a marking on the body nodes from `firstNode` on, and on the legs if wanted. */
export function withMarking(
  definition: CreatureDefinition,
  marking: Marking,
  { firstNode = 0, isOnLegs = false } = {},
): CreatureDefinition {
  return {
    ...definition,
    body: definition.body.map((node, i) => (i < firstNode ? node : { ...node, marking })),
    legs: isOnLegs ? definition.legs.map((leg) => ({ ...leg, marking })) : definition.legs,
  };
}

/** Returns the problems of a definition; empty when it can be built. */
export function validateDefinition(definition: CreatureDefinition): string[] {
  const problems: string[] = [];
  if (definition.body.length === 0) problems.push('body is empty');
  const checkLooks = (name: string, parts: readonly { skin?: Skin; marking?: Marking }[]) =>
    parts.forEach(({ skin, marking }, i) => {
      if (marking && !MARKINGS.includes(marking)) problems.push(`${name} ${i}: unknown marking`);
      if (skin && !SKINS.includes(skin)) problems.push(`${name} ${i}: unknown skin`);
    });
  checkLooks('body node', definition.body);
  checkLooks('leg pair', definition.legs);
  checkLooks('appendage', definition.appendages ?? []);
  if (definition.jointSkin && !SKINS.includes(definition.jointSkin)) problems.push('joints: unknown skin');
  const { swingFraction, maxStride, minCadence } = definition.gait;
  if (swingFraction <= 0 || swingFraction > 0.5) problems.push('gait: swing fraction must be within 0..0.5');
  if (maxStride <= 0 || minCadence <= 0) problems.push('gait: stride and cadence must be positive');
  definition.body.forEach(({ rise, slope, bend }, i) => {
    if (bend && (rise || slope)) problems.push(`body node ${i}: rise and slope need a rigid node`);
  });
  const { travelAngle = 0 } = definition.movement;
  if (travelAngle < 0 || travelAngle > 90) problems.push('movement: travel angle must be within 0..90');
  if (travelAngle !== 0 && definition.body.some(({ bend }) => bend)) problems.push('movement: a travel angle needs a rigid body');
  const checkThickness = (name: string, chains: readonly Parameters<typeof nodeThicknesses>[0][]) =>
    chains.forEach((chain, i) => {
      if (nodeThicknesses(chain).some((thickness) => thickness <= 0)) problems.push(`${name} ${i}: thickness must be positive`);
    });
  checkThickness('leg pair', definition.legs);
  checkThickness('appendage', definition.appendages ?? []);
  definition.legs.forEach((leg, i) => {
    if (!definition.body[leg.bodyNode]) problems.push(`leg pair ${i}: body node ${leg.bodyNode} does not exist`);
    if (leg.segments.length === 0) problems.push(`leg pair ${i}: no segments`);
    leg.segments.forEach(({ length, joint, flatness = 0 }, j) => {
      if (flatness < 0 || flatness >= 1) problems.push(`leg pair ${i}, segment ${j}: flatness must be within 0..1`);
      if (length <= 0) problems.push(`leg pair ${i}, segment ${j}: length must be positive`);
      if (joint.rest < joint.min || joint.rest > joint.max) {
        problems.push(`leg pair ${i}, segment ${j}: rest angle outside joint range`);
      }
    });
  });
  definition.eyes?.forEach(({ at, radius }, i) => {
    if (Math.hypot(...at) >= 1) problems.push(`eye ${i}: outside the front of the body`);
    if (radius <= 0) problems.push(`eye ${i}: radius must be positive`);
  });
  definition.appendages?.forEach((appendage, i) => {
    if (!definition.body[appendage.bodyNode]) problems.push(`appendage ${i}: body node ${appendage.bodyNode} does not exist`);
    if (appendage.segments.length === 0) problems.push(`appendage ${i}: no segments`);
    appendage.segments.forEach(({ length, joint }, j) => {
      if (length <= 0) problems.push(`appendage ${i}, segment ${j}: length must be positive`);
      if (joint.rest < joint.min || joint.rest > joint.max) {
        problems.push(`appendage ${i}, segment ${j}: rest angle outside joint range`);
      }
    });
  });
  const { wings = [], wingbeat, flying } = definition;
  if (wings.length > 0 && !flying) problems.push('wings need flying limits');
  if (flying && Object.values(flying).some((value) => typeof value === 'number' && value <= 0)) problems.push('flying: limits must be positive');
  if (wings.length > 0 && !wingbeat) problems.push('wings need a wingbeat');
  if (wingbeat && (wingbeat.rate <= 0 || wingbeat.unfoldTime <= 0 || wingbeat.spinUpTime <= 0)) {
    problems.push('wingbeat: rate and times must be positive');
  }
  definition.wingCases?.forEach(({ bodyNode, size }, i) => {
    if (!definition.body[bodyNode]) problems.push(`wing case ${i}: body node ${bodyNode} does not exist`);
    if (size.some((value) => value <= 0)) problems.push(`wing case ${i}: size must be positive`);
  });
  wings.forEach(({ bodyNode, segments, outline, veins, isCoupled }, i) => {
    if (!definition.body[bodyNode]) problems.push(`wing ${i}: body node ${bodyNode} does not exist`);
    if (segments.length === 0 || segments.some(({ length }) => length <= 0)) problems.push(`wing ${i}: segments must have a length`);
    if (outline.some(([segment]) => !segments[segment])) problems.push(`wing ${i}: outline names a missing segment`);
    const count = segments.length + 1 + outline.length;
    if (veins.some((vein) => vein.some((point) => point < 0 || point >= count))) problems.push(`wing ${i}: vein names a missing point`);
    if (i === 0 && isCoupled) problems.push(`wing ${i}: no wing to couple to`);
  });
  return problems;
}
