import { Quaternion, Vector3 } from 'three';
import { validateDefinition } from '../../shared/creature-definition';
import { createAbsorber } from '../absorber';
import { expandAppendages } from '../appendage';
import type { Approach } from '../approach';
import { balanceOf } from '../balance';
import { createBodyChain, type Frame } from '../body-chain';
import { createFlying } from '../flying';
import { createImpact } from '../impact';
import type { JumpPath } from '../jump';
import type { MoveInput } from '../move-input';
import { createPerception } from '../perception';
import { createSurface } from '../surface';
import { createWings } from '../wings';
import { createLegs } from './legs';
import type { CreatureMode, CreatureOptions, CreaturePerception } from './types';
import { RADIANS } from '../math';
import { createCharge } from '../charge';
import { CLEARANCE } from '../jump';

export { CLEARANCE };

/** above this the creature counts as on the floor and the control frame returns to the world */
export const FLOOR_UP = 0.95;
/** how far above and below the wanted position the ground is searched at the start */
const SPAWN_SEARCH = 2;
/** how fast a falling creature turns its feet down, per second */
export const RIGHTING_RATE = 6;
/** how deep the body crouches at full charge, in stance heights */
export const CROUCH_DEPTH = 0.6;
/** ducked: how far the body goes down, in stance heights, and the share of its speed and longest stride left */
export const DUCK = { depth: 0.35, speed: 0.5, stride: 0.7, rate: 3 };
/** impact speed that gives the deepest dip on landing */
export const HARD_LANDING = 10;
/** speed of an impact after a fall that makes a creature go limp, meters per second */
const LIMP_IMPACT = 9;

export const leftAxis = new Vector3(1, 0, 0);
export const forwardAxis = new Vector3(0, 0, 1);
export const identity = new Quaternion();
export const still: MoveInput = { x: 0, z: 0 };

/** an approach under way, its time, and whether a move key may break it off */
export interface Landing {
  path: Approach;
  course: Vector3;
  time: number;
  isArmed: boolean;
}

export type CreatureContext = ReturnType<typeof createContext>;

/** Everything the subsystems of one creature share: what it is made of and the state it is in. */
export function createContext(options: CreatureOptions) {
  const { rapier, world, definition } = options;
  const problems = validateDefinition(definition);
  if (problems.length > 0) throw new Error(`Invalid creature definition: ${problems.join('; ')}`);
  const { gait, movement } = definition;

  const scale = definition.scale ?? 1;
  /** speeds that go with the size under the same gravity */
  const pace = Math.sqrt(scale);
  const surface = createSurface(rapier, world, scale, options.isGround);
  const senses = createPerception(surface, scale);
  /** the body origin: the lead body node, stance height above the surface */
  const position = options.position?.clone() ?? new Vector3();
  // place the creature on the ground next to the wanted position
  // from just above first, so a ceiling is not taken for the ground; from higher up for a position inside a hill
  const ground =
    surface.groundBelow(position, definition.stanceHeight, SPAWN_SEARCH) ?? surface.groundBelow(position, SPAWN_SEARCH);
  position.y = (ground ?? position.y) + definition.stanceHeight;
  const up = new Vector3(0, 1, 0);
  const forward = new Vector3(Math.sin(options.heading ?? 0), 0, Math.cos(options.heading ?? 0));
  const orientation = new Quaternion();
  const control = new Quaternion();
  const velocity = new Vector3();

  const head: Frame = { position, orientation, up };
  const chain = createBodyChain(definition.body, head, surface, definition.stanceHeight, scale);
  const legs = createLegs(definition, chain);
  const appendages = expandAppendages(definition);
  const wings = definition.wings?.length ? createWings(definition.wings, definition.wingbeat!, definition.wingCases) : null;
  const flyStep = definition.flying && createFlying(surface, definition.flying, definition.stanceHeight);
  const perception: CreaturePerception = {
    feet: legs.map((leg) => ({ isTouching: false, point: leg.state.foot, normal: leg.plantedNormal, foothold: leg.foothold })),
    body: { distance: Infinity },
    ahead: null,
    impact: null,
    rays: [],
  };

  return {
    definition,
    gait,
    movement,
    scale,
    pace,
    surface,
    senses,
    position,
    up,
    forward,
    orientation,
    control,
    velocity,
    chain,
    legs,
    headLegs: legs.filter((leg) => leg.isHeadLeg),
    appendages,
    wings,
    flyStep,
    perception,
    absorber: createAbsorber(),
    /** a fall ended harder than it can take */
    impact: createImpact(LIMP_IMPACT),
    travelAngle: (movement.travelAngle ?? 0) * RADIANS,
    turnSpeed: 0,
    cycle: 0,
    /** seconds simulated, drives the sway */
    age: 0,
    /** the gait as walked with the legs still whole */
    walking: gait,
    /** 0..1, how badly the creature limps */
    limp: 0,
    balance: balanceOf(legs.map(() => true)),
    /** which side goes first when walking at an angle: 1 left, -1 right */
    travelSide: 1,
    /** seconds the creature has been standing with every foot down */
    stillTime: 0,
    mode: 'attached' as CreatureMode,
    airTime: 0,
    jumpPath: null as JumpPath | null,
    charge: createCharge(movement.chargeTime),
    /** told to duck, and how far down it is, 0..1 */
    isDucking: false,
    duck: 0,
    /** heights over the ground between which it gets under things only ducked */
    headroom: { low: 0, high: 0 },
    chargeToward: new Vector3(),
    /** let go of the jump key: it pushes off as soon as a limb can */
    pending: null as { share: number; target: { point: Vector3; normal: Vector3 } | null } | null,
    /** of the body in the air */
    spin: new Vector3(),
    airLimits: { spin: 0, change: 0 },
    /** the frame a landing still turns to */
    settling: null as Quaternion | null,
    /** latest move input, so a landing knows whether to run on */
    isSteered: false,
    isSprinting: false,
    lookAt: null as Vector3 | null,
    isTurningToLook: false,
    isGliding: false,
    touchDown: new Quaternion(),
    landingUp: new Vector3(),
    landingForward: new Vector3(),
    landingFrame: new Quaternion(),
    landingSpot: new Vector3(),
    landing: null as Landing | null,
    /** nose up, halfway onto a ceiling */
    rearing: new Quaternion(),
    isCeiling: false,
  };
}
