/** Plain data describing a creature. Lengths in meters, angles in degrees. Body space: +z forward, +y up, +x left. */
export type JointAxis = 'yaw' | 'pitch';

export interface JointDefinition {
  /** yaw turns around the body up axis, pitch lifts (positive) or lowers the segment and all that follow */
  axis: JointAxis;
  min: number;
  max: number;
  rest: number;
}

export interface SegmentDefinition {
  length: number;
  thickness: number;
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
  /** gait phase of the left and the right leg, 0..1 */
  phase: readonly [number, number];
  segments: readonly SegmentDefinition[];
}

/** A chain that does not touch the ground, such as a pincer or a tail. */
export interface AppendageDefinition {
  /** decides how the end is drawn */
  tip: 'pincer' | 'stinger' | 'palp' | 'fang';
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
  segments: readonly SegmentDefinition[];
}

/** An eye on the front of the lead body node. */
export interface EyeDefinition {
  /** place seen from the front, as shares of the node's half width and half height; positive x is left */
  at: readonly [number, number];
  radius: number;
}

export interface BodyNodeDefinition {
  /** width, height, length */
  size: readonly [number, number, number];
  /** distance behind the previous body node, 0 for the lead */
  spacing: number;
  /** degrees this node may bend against the one before; left out or 0 = rigid */
  bend?: number;
}

export interface GaitDefinition {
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

export interface CreatureDefinition {
  /** i18n key suffix */
  id: string;
  stanceHeight: number;
  body: readonly BodyNodeDefinition[];
  legs: readonly LegPairDefinition[];
  appendages?: readonly AppendageDefinition[];
  eyes?: readonly EyeDefinition[];
  gait: GaitDefinition;
  movement: MovementDefinition;
}

/** Returns the problems of a definition; empty when it can be built. */
export function validateDefinition(definition: CreatureDefinition): string[] {
  const problems: string[] = [];
  if (definition.body.length === 0) problems.push('body is empty');
  const { swingFraction, maxStride, minCadence } = definition.gait;
  if (swingFraction <= 0 || swingFraction > 0.5) problems.push('gait: swing fraction must be within 0..0.5');
  if (maxStride <= 0 || minCadence <= 0) problems.push('gait: stride and cadence must be positive');
  definition.legs.forEach((leg, i) => {
    if (!definition.body[leg.bodyNode]) problems.push(`leg pair ${i}: body node ${leg.bodyNode} does not exist`);
    if (leg.segments.length === 0) problems.push(`leg pair ${i}: no segments`);
    leg.segments.forEach(({ length, joint }, j) => {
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
  return problems;
}
