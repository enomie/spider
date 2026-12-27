/** Resizes a whole creature. Lengths grow with the factor; speeds with its root, as gravity stays the same. */
import type { CreatureDefinition, SegmentDefinition } from './creature-definition';

/** size of the living creatures against the dimensions written in their presets */
export const LIVING_SCALE = 2 / 3;

type Triple = readonly [number, number, number];

export function scaleCreature(definition: CreatureDefinition, factor: number): CreatureDefinition {
  const pace = Math.sqrt(factor);
  const triple = ([x, y, z]: Triple): Triple => [x * factor, y * factor, z * factor];
  const chain = <T extends { mount: Triple; segments: readonly SegmentDefinition[]; tipThickness?: number }>(part: T): T => ({
    ...part,
    mount: triple(part.mount),
    segments: part.segments.map((s) => ({ ...s, length: s.length * factor, thickness: s.thickness * factor })),
    ...(part.tipThickness !== undefined && { tipThickness: part.tipThickness * factor }),
  });
  const { body, legs, appendages, eyes, wings, wingCases, flying, gait, movement } = definition;
  return {
    ...definition,
    scale: (definition.scale ?? 1) * factor,
    stanceHeight: definition.stanceHeight * factor,
    body: body.map((node) => ({ ...node, size: triple(node.size), spacing: node.spacing * factor, ...(node.rise !== undefined && { rise: node.rise * factor }) })),
    legs: legs.map((leg) => ({ ...chain(leg), reach: leg.reach * factor })),
    ...(appendages && { appendages: appendages.map(chain) }),
    ...(wings && {
      wings: wings.map((wing) => ({
        ...wing,
        mount: triple(wing.mount),
        segments: wing.segments.map((s) => ({ length: s.length * factor, thickness: s.thickness * factor })),
        outline: wing.outline.map(([segment, share, back]) => [segment, share, back * factor] as const),
      })),
    }),
    ...(flying && {
      flying: {
        ...flying,
        speed: flying.speed * pace,
        sprintSpeed: flying.sprintSpeed * pace,
        acceleration: flying.acceleration * pace,
        turnRate: flying.turnRate / pace,
      },
    }),
    ...(wingCases && { wingCases: wingCases.map((w) => ({ ...w, mount: triple(w.mount), size: triple(w.size) })) }),
    ...(eyes && { eyes: eyes.map((eye) => ({ ...eye, radius: eye.radius * factor })) }),
    gait: {
      ...gait,
      maxStride: gait.maxStride * factor,
      sprintStride: gait.sprintStride * factor,
      stepHeight: gait.stepHeight * factor,
      sprintStepHeight: gait.sprintStepHeight * factor,
      // short legs tick faster, long ones slower
      minCadence: gait.minCadence / pace,
    },
    movement: {
      ...movement,
      speed: movement.speed * pace,
      sprintSpeed: movement.sprintSpeed * pace,
      acceleration: movement.acceleration * pace,
      turnRate: movement.turnRate / pace,
      jumpSpeed: movement.jumpSpeed * pace,
      sprintJumpSpeed: movement.sprintJumpSpeed * pace,
    },
  };
}

/** The creature at the dimensions written in its preset, the size the obstacle course is built for. */
export const atModelSize = (definition: CreatureDefinition): CreatureDefinition =>
  scaleCreature(definition, 1 / (definition.scale ?? 1));
