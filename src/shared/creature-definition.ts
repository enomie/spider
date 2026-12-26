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
  segments: readonly SegmentDefinition[];
}

export interface BodyNodeDefinition {
  /** width, height, length */
  size: readonly [number, number, number];
  /** distance behind the previous body node, 0 for the lead */
  spacing: number;
}

export interface CreatureDefinition {
  /** i18n key suffix */
  id: string;
  stanceHeight: number;
  body: readonly BodyNodeDefinition[];
  legs: readonly LegPairDefinition[];
}

/** Returns the problems of a definition; empty when it can be built. */
export function validateDefinition(definition: CreatureDefinition): string[] {
  const problems: string[] = [];
  if (definition.body.length === 0) problems.push('body is empty');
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
  return problems;
}
