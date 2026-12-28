import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { nodeThicknesses, validateDefinition, type CreatureDefinition } from '../shared/creature-definition';
import { GRAVITY } from '../shared/constants';
import { computeAppendagePoints, expandAppendages } from './appendage';
import { planApproach, type Approach } from './approach';
import { balanceOf, canHold } from './balance';
import { createAbsorber } from './absorber';
import { createBodyChain, type Frame } from './body-chain';
import { createBodyClearance } from './body-clearance';
import { createFlying } from './flying';
import { adaptGait, cadenceFor, swingProgress } from './gait';
import { createGaze, REACTION } from './gaze';
import { jumpPathPoint, planJumpPath, type JumpPath } from './jump';
import { airbornePose, liftBlend } from './jump-pose';
import { createPerception, type BodySense, type Impact, type Obstruction } from './perception';
import { hitLegs, type LegHit, type SeveredPiece } from './severing';
import { solveLeg, type LegChain } from './leg-solver';
import { createSurface, type GroundFilter, type Ray } from './surface';
import { createWings } from './wings';

export const TICK = 1 / 120;
/** longest frame that is simulated; anything longer is dropped instead of catching up */
const MAX_FRAME = 0.1;
/** a standing creature steps until every foot is this close to its foothold */
const SETTLE_DISTANCE = 0.08;
/** steps a standing leg may take to get comfortable; then it rests, or footholds and body chase each other */
const SETTLE_STEPS = 2;
/** ticks from one look at the feet of a resting creature to the next */
const REST_CHECK_TICKS = 30;
/** seconds without movement or a swinging foot after which the body holds its pose */
const REST_AFTER = 0.4;
/** how fast the body follows the surface under its feet, per second */
const ALIGN_RATE = 14;
/** above this the creature counts as on the floor and the control frame returns to the world */
const FLOOR_UP = 0.95;
/** share of the stance height the body node keeps from any surface */
const CLEARANCE = 0.65;
/** how far above and below the wanted position the ground is searched at the start */
const SPAWN_SEARCH = 2;
/** with no surface this close to the body there is nothing to hold, in stance heights */
const DETACH = 3;
/** how far a fall is followed to find the impact, seconds */
const FALL_HORIZON = 1.5;
/** speed away from the surface when letting go */
const PUSH_OFF = 1.5;
/** how fast a falling creature turns its feet down, per second */
const RIGHTING_RATE = 6;
/** speed of the push off into flight, as a share of the jump speed */
const TAKE_OFF = 0.75;
/** how far the rear moves while pumping, share of its length */
const PUMP = 0.16;
/** seconds before touch down from flight in which the body turns to the surface */
const TURN_TIME = 0.5;
/** flying this much into a surface (cosine) lands on it; flatter, it slides along */
const INTO = 0.6;
/** how far ahead a surface offers itself for landing: stance heights, and seconds of flight */
const OFFER = { heights: 3, seconds: 0.2 };
/** seconds after take-off, and between two tries, before a landing is looked for */
const RETRY = 0.25;
/** how fast the legs of a node coming down leave their jump pose, per second */
const RAISED_RATE = 20;
/** jump speed with no charge, as a share of the full one */
const MIN_POWER = 0.35;
/** how deep the body crouches at full charge, in stance heights */
const CROUCH_DEPTH = 0.6;
/** how far the nose lifts at full charge, radians */
const CROUCH_LEAN = 0.22;
/** seconds to the deepest point of a soft and a hard landing, at most */
const ABSORB_TIME = [0.04, 0.09] as const;
/** seconds before touch down in which the legs reach for their footholds */
const PREPARE_TIME = 0.22;
/** share of that time after which the leading legs are down; the others follow */
const LEADING_REACH = 0.75;
/** a fall never turns faster toward its landing than over this many seconds */
const MIN_TURN_TIME = 0.1;
/** share of a swing after which the foot keeps its foothold */
const COMMITTED = 0.5;
/** how fast a swinging foot turns toward a foothold that moved, per second */
const RETARGET_RATE = 30;
/** fastest a swing target moves, on top of twice the body speed */
const RETARGET_SPEED = 16;
/** surfaces whose normals agree less than this (cosine) are different ones */
const OTHER_SURFACE = 0.7;
/** share of the legs that must find a foothold, or a jump target is refused */
const SUPPORT = 0.5;
/** impact speed that gives the deepest dip on landing */
const HARD_LANDING = 10;
/** speed of an impact after a fall that makes a creature go limp, meters per second */
const LIMP_IMPACT = 9;
/** how much closer the other side must be (cosine) before a sideways walker changes it */
const SIDE_MARGIN = 0.1;
/** a limping creature: full limp from this share of lost legs, and the speed it loses steadily and in each lurch */
const LIMP = { full: 1 / 3, steady: 0.2, lurch: 0.3 };
/** how fast the body sags or straightens up, per second */
const SAG_RATE = 4;
/** leg pairs that decide where up is and how high the lead body node sits */
const HEAD_PAIRS = 4;
/** radians a point has to be off the heading before a standing creature turns to it, and where it stops */
const LOOK_START = 0.35;
const LOOK_STOP = 0.05;
/** a point closer than this to the lead body node, in stance heights, gives no direction */
const LOOK_NEAR = 2;
/** how far an eye stalk leans toward what it looks at, radians */
const STALK_LEAN = 0.4;
/** something closer than this to the lead body node, in its widths, is threatened */
const THREAT_NEAR = 2.5;
/** how fast the threat posture comes and goes, per second */
const THREAT_RATE = 6;
/** twitching of a stump: radians at rest and added by a fresh cut, how fast the cut calms down, and beats per second */
const TWITCH = { rest: 0.05, fresh: 0.45, calm: 1.2, rate: 7 };

export interface LegPose {
  bodyNode: number;
  /** world positions from mount to foot */
  points: Vector3[];
  /** segments still on the leg; points beyond them have no meaning */
  segmentCount: number;
  /** where the foot is meant to be; the last point follows it as far as the joint ranges allow */
  foot: Vector3;
  isSwinging: boolean;
}

export interface CreaturePose {
  /** body space to world: +z forward, +y away from the surface */
  orientation: Quaternion;
  bodyNodes: Vector3[];
  bodyOrientations: Quaternion[];
  legs: LegPose[];
  /** world positions from mount to tip */
  appendages: { points: Vector3[] }[];
  /** as in `wings.ts`, in world positions */
  wings: { points: Vector3[]; samples: Vector3[][]; blur: number }[];
  wingCases: { position: Vector3; orientation: Quaternion }[];
}

/**
 * Wanted movement as if on the floor, in world x/z; length 0..1 sets the share of top speed. On walls and ceilings it
 * is carried along with the surface, so a held direction keeps going the same way.
 */
export interface MoveInput {
  x: number;
  z: number;
  /** wanted climb while flying, -1..1; ignored on a surface */
  y?: number;
  /** where the view looks: a flyer that holds its heading faces there */
  facing?: { x: number; z: number };
  /** faster running and stronger jumps */
  isSprinting?: boolean;
}

/** What the creature sensed in the last tick. Read only. */
export interface CreaturePerception {
  /** one per leg, in the order of `pose.legs` */
  feet: { isTouching: boolean; point: Vector3; normal: Vector3; foothold: Vector3 }[];
  body: BodySense;
  /** first obstruction along the movement; null while standing, airborne or with a clear way */
  ahead: Obstruction | null;
  /** only while airborne */
  impact: Impact | null;
  /** rays of the last tick; empty unless the debug view is on */
  rays: Ray[];
}

export interface Creature {
  readonly definition: CreatureDefinition;
  /** interpolated between ticks, for drawing */
  readonly pose: CreaturePose;
  /** whether it has hit something hard enough to go limp since last asked, see `creature-ragdoll.ts` */
  takeImpact(): boolean;
  update(dt: number, input?: MoveInput): void;
  readonly mode: CreatureMode;
  readonly perception: CreaturePerception;
  /** collects the rays of each tick in `perception.rays` */
  setDebug(isOn: boolean): void;
  /** whether a jump onto this surface point is possible from here */
  /** uses the charged power while charging, else full power */
  canJump(point: Vector3, normal: Vector3): boolean;
  /** jumps onto a surface point, or flies there and lands; false if it cannot be reached or the creature is falling */
  jump(point: Vector3, normal: Vector3, power?: number): boolean;
  /** lets go of the surface, or stops flying, and falls */
  letGo(): void;
  /** starts or continues charging a jump; a standing creature turns toward `toward`, a walking one walks on */
  charge(toward?: Vector3): void;
  /** jumps with the charged power (a winged creature charged through its flight preparation has flown off before): onto the target if the power suffices, else as far as it carries toward it */
  release(target?: { point: Vector3; normal: Vector3 } | null): void;
  cancelCharge(): void;
  /** turns a standing creature, or its eye stalks, toward a world point; null looks ahead */
  look(toward: Vector3 | null): void;
  /** too few legs to stand on: it lies and can neither walk nor jump */
  readonly isDowned: boolean;
  /** 0..1 while charging, otherwise 0 */
  readonly power: number;
  /** 0..1 flight preparation of a winged creature that is charged past full power, otherwise falling back to 0 */
  readonly preparation: number;
  /** the first leg segment a shot meets; `margin` widens the legs */
  hit(origin: Vector3, direction: Vector3, margin?: number): LegHit | null;
  /** cuts a leg off from this segment outward; null if nothing is left there */
  sever(leg: number, segment: number): SeveredPiece | null;
  /** gives every leg its segments back */
  heal(): void;
  /** the world moved its origin by (x, z): every position moves by the opposite */
  shift(x: number, z: number): void;
}

export type CreatureMode = 'attached' | 'airborne' | 'flying';

export interface CreatureOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: CreatureDefinition;
  position?: Vector3;
  heading?: number;
  /** left out = every collider is ground */
  isGround?: GroundFilter;
}

interface Leg {
  chain: LegChain;
  /** body node whose motion the leg follows: the head for rigid nodes */
  frame: number;
  /** rest point and mount relative to that frame */
  rest: Vector3;
  anchor: Vector3;
  isHeadLeg: boolean;
  /** ahead of the middle of the head legs, in the direction of travel */
  isLeading: boolean;
  /** longest distance from mount to foot */
  span: number;
  phase: number;
  angles: number[];
  /** foot position at liftoff, relative to the rest point, in body space */
  liftoff: Vector3;
  /** where the probe currently finds ground for this leg */
  foothold: Vector3;
  normal: Vector3;
  /** where the swing is heading: follows the foothold, but never leaps after it */
  swingEnd: Vector3;
  /** the swing time is over but the foot has not arrived */
  isLate: boolean;
  hasGround: boolean;
  isOnGround: boolean;
  /** its body node is still coming down from a landing */
  isRaised: boolean;
  /** surface direction under the planted foot */
  plantedNormal: Vector3;
  /** how often it may still step while the creature stands */
  settleSteps: number;
  /** `age` at the latest cut */
  cutAt: number;
  state: LegPose;
}

const createPose = (
  bodyCount: number,
  legs: readonly LegPose[],
  segmentCounts: readonly number[],
  wings: readonly { points: readonly Vector3[]; samples: readonly (readonly Vector3[])[] }[],
  caseCount: number,
): CreaturePose => ({
  wingCases: Array.from({ length: caseCount }, () => ({ position: new Vector3(), orientation: new Quaternion() })),
  wings: wings.map(({ points, samples }) => ({
    points: points.map((point) => point.clone()),
    samples: samples.map((sample) => sample.map((point) => point.clone())),
    blur: 0,
  })),
  appendages: segmentCounts.map((count) => ({ points: Array.from({ length: count + 1 }, () => new Vector3()) })),
  orientation: new Quaternion(),
  bodyNodes: Array.from({ length: bodyCount }, () => new Vector3()),
  bodyOrientations: Array.from({ length: bodyCount }, () => new Quaternion()),
  legs: legs.map((leg) => ({
    ...leg,
    foot: leg.foot.clone(),
    points: leg.points.map((point) => point.clone()),
  })),
});

/** Writes the blend of two poses into `out`. */
function blendPose(out: CreaturePose, from: CreaturePose, to: CreaturePose, t: number): void {
  out.orientation.slerpQuaternions(from.orientation, to.orientation, t);
  out.bodyNodes.forEach((node, i) => node.lerpVectors(from.bodyNodes[i]!, to.bodyNodes[i]!, t));
  out.bodyOrientations.forEach((q, i) => q.slerpQuaternions(from.bodyOrientations[i]!, to.bodyOrientations[i]!, t));
  out.appendages.forEach(({ points }, i) =>
    points.forEach((point, j) => point.lerpVectors(from.appendages[i]!.points[j]!, to.appendages[i]!.points[j]!, t)),
  );
  out.wingCases.forEach(({ position, orientation }, i) => {
    position.lerpVectors(from.wingCases[i]!.position, to.wingCases[i]!.position, t);
    orientation.slerpQuaternions(from.wingCases[i]!.orientation, to.wingCases[i]!.orientation, t);
  });
  out.wings.forEach((wing, i) => {
    const a = from.wings[i]!;
    const b = to.wings[i]!;
    wing.blur = MathUtils.lerp(a.blur, b.blur, t);
    wing.points.forEach((point, j) => point.lerpVectors(a.points[j]!, b.points[j]!, t));
    wing.samples.forEach((sample, k) => sample.forEach((point, j) => point.lerpVectors(a.samples[k]![j]!, b.samples[k]![j]!, t)));
  });
  out.legs.forEach((leg, i) => {
    const a = from.legs[i]!;
    const b = to.legs[i]!;
    // a blend that still contains part of a swing counts as swinging
    leg.isSwinging = a.isSwinging || b.isSwinging;
    leg.segmentCount = b.segmentCount;
    leg.foot.lerpVectors(a.foot, b.foot, t);
    leg.points.forEach((point, j) => point.lerpVectors(a.points[j]!, b.points[j]!, t));
  });
}

function copyPose(out: CreaturePose, from: CreaturePose): void {
  blendPose(out, from, from, 0);
}

export function createCreature(options: CreatureOptions): Creature {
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
  let turnSpeed = 0;
  let cycle = 0;
  let pending = 0;
  const head: Frame = { position, orientation, up };
  const chain = createBodyChain(definition.body, head, surface, definition.stanceHeight, scale);

  const legs: Leg[] = definition.legs.flatMap((pair, pairIndex) =>
    ([1, -1] as const).map((side, i) => {
      const [x, y, z] = pair.mount;
      const theta = side * MathUtils.degToRad(pair.heading);
      const isRigid = chain.isRigid[pair.bodyNode]!;
      const behind = isRigid ? chain.offsets[pair.bodyNode]! : 0;
      return {
        frame: isRigid ? 0 : pair.bodyNode,
        anchor: new Vector3(x * side, y, z - behind),
        isHeadLeg: pairIndex < HEAD_PAIRS,
        isLeading: false,
        rest: new Vector3(
          x * side + Math.sin(theta) * pair.reach,
          -definition.stanceHeight,
          z - behind + Math.cos(theta) * pair.reach,
        ),
        span: pair.segments.reduce((sum, segment) => sum + segment.length, 0),
        foothold: new Vector3(),
        normal: new Vector3(0, 1, 0),
        swingEnd: new Vector3(),
        isLate: false,
        hasGround: false,
        isOnGround: false,
        isRaised: false,
        plantedNormal: new Vector3(0, 1, 0),
        settleSteps: SETTLE_STEPS,
        chain: { mount: new Vector3(x * side, y, z), side, heading: pair.heading, segments: pair.segments },
        phase: pair.phase[i]!,
        angles: [],
        liftoff: new Vector3(),
        cutAt: 0,
        state: {
          bodyNode: pair.bodyNode,
          points: Array.from({ length: pair.segments.length + 1 }, () => new Vector3()),
          segmentCount: pair.segments.length,
          foot: new Vector3(),
          isSwinging: false,
        },
      };
    }),
  );
  const headLegs = legs.filter((leg) => leg.isHeadLeg);
  /** the gait as walked with the legs still whole */
  let walking = gait;
  /** 0..1, how badly the creature limps */
  let limp = 0;
  let balance = balanceOf(legs.map(() => true));
  /** the sag as shown, on its way to the balance */
  const sag = { roll: 0, pitch: 0, drop: 0 };
  const definedPhases = legs.map((leg) => leg.phase);
  const adapt = (): void => {
    const isIntact = legs.map((leg) => leg.state.segmentCount === leg.chain.segments.length);
    const { phases, swingFraction } = adaptGait(gait, definedPhases, isIntact);
    legs.forEach((leg, i) => (leg.phase = phases[i]!));
    walking = { ...gait, swingFraction };
    balance = balanceOf(isIntact);
    if (balance.isDowned) cancelCharge();
    limp = Math.min(1, isIntact.filter((whole) => !whole).length / legs.length / LIMP.full);
  };
  const travelAngle = MathUtils.degToRad(movement.travelAngle ?? 0);
  /** which side goes first when walking at an angle: 1 left, -1 right */
  let travelSide = 1;
  const leadWith = (side: number): void => {
    travelSide = side;
    const along = (leg: Leg) =>
      leg.rest.x * side * Math.sin(travelAngle) + (leg.rest.z - chain.offsets[leg.frame]!) * Math.cos(travelAngle);
    const middle = headLegs.reduce((sum, leg) => sum + along(leg), 0) / headLegs.length;
    for (const leg of legs) leg.isLeading = leg.isHeadLeg && along(leg) > middle + 1e-6;
  };
  leadWith(travelSide);
  /** distance of the outermost foot from the body, for the foot speed while turning */
  const footRadius = Math.max(0, ...legs.map((leg) => Math.hypot(leg.rest.x, leg.rest.z)));

  const appendages = expandAppendages(definition);
  const segmentCounts = appendages.map((appendage) => appendage.segments.length);
  /** seconds simulated, drives the sway */
  let age = 0;

  const wings = definition.wings?.length ? createWings(definition.wings, definition.wingbeat!, definition.wingCases) : null;
  const flyStep = definition.flying && createFlying(surface, definition.flying, definition.stanceHeight);
  const level = new Vector3();
  let isGliding = false;
  const wingList = wings?.wings ?? [];
  const caseList = wings?.cases ?? [];

  const states = legs.map((leg) => leg.state);
  const current = createPose(definition.body.length, states, segmentCounts, wingList, caseList.length);
  current.legs = states;

  const perception: CreaturePerception = {
    feet: legs.map((leg) => ({ isTouching: false, point: leg.state.foot, normal: leg.plantedNormal, foothold: leg.foothold })),
    body: { distance: Infinity },
    ahead: null,
    impact: null,
    rays: [],
  };
  let isDebug = false;
  /** seconds the creature has been standing with every foot down */
  let stillTime = 0;
  /** something changed: every leg may settle again */
  const unrest = (): void => {
    for (const leg of legs) leg.settleSteps = SETTLE_STEPS;
    stillTime = 0;
  };
  /** contacts of the standing feet; a foot whose ground is gone lets go */
  const feel = (): void => {
    legs.forEach((leg, i) => {
      const isTouching = !leg.state.isSwinging && leg.isOnGround && senses.isTouching(leg.state.foot);
      perception.feet[i]!.isTouching = isTouching;
      if (!leg.state.isSwinging && leg.isOnGround && !isTouching) unrest();
      if (!leg.state.isSwinging) leg.isOnGround = isTouching;
    });
  };
  const direction = new Vector3();
  const watch = (): void => {
    const speed = velocity.length();
    perception.ahead =
      speed > 1e-3
        ? senses.lookAhead(position, up, direction.copy(velocity).divideScalar(speed), speed, definition.stanceHeight)
        : null;
  };

  const basis = new Matrix4();
  const side = new Vector3();
  const orient = (): void => {
    // keep forward in the surface plane
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    orientation.setFromRotationMatrix(basis.makeBasis(side.crossVectors(up, forward), up, forward));
  };

  const turned = new Quaternion();
  const reach = new Vector3();
  const mount = new Vector3();
  const anchor = new Vector3();
  const travel = new Vector3();
  /**
   * Looks for ground around the rest point of a leg, `ahead` seconds from now at the current movement. Writes the rest
   * point into `rest` and the ground into `leg.foothold`; without ground the foothold is the rest point.
   */
  const probe = (leg: Leg, ahead: number, rest: Vector3, shift: number): void => {
    const node = chain.nodes[leg.frame]!;
    if (leg.frame === 0) {
      turned.setFromAxisAngle(up, turnSpeed * ahead).multiply(orientation);
      travel.copy(velocity);
    } else {
      // a bending node moves along its own forward, as fast as the head
      turned.copy(node.orientation);
      travel.set(0, 0, 1).applyQuaternion(turned).multiplyScalar(velocity.length());
    }
    mount.copy(node.position).addScaledVector(travel, ahead);
    rest.copy(leg.rest).applyQuaternion(turned).add(mount);
    reach.copy(rest).addScaledVector(travel, shift).sub(mount);
    anchor.copy(leg.anchor).applyQuaternion(turned).add(mount);
    leg.hasGround = surface.findFoothold(
      mount, node.up, reach, definition.stanceHeight, anchor, leg.span, leg.foothold, leg.normal,
    );
    if (!leg.hasGround) {
      leg.foothold.copy(mount).add(reach);
      leg.normal.copy(node.up);
    }
  };

  const travelling = new Vector3();
  /** where the creature walks to when it goes ahead: its heading turned by the travel angle */
  const travelDirection = (): Vector3 => travelling.copy(forward).applyAxisAngle(up, travelSide * travelAngle);
  const facing = new Vector3();
  /** the heading with which `side` goes toward `direction` */
  const facingFor = (direction: Vector3, normal: Vector3, side: number): Vector3 =>
    facing.copy(direction).applyAxisAngle(normal, -side * travelAngle);
  /** the side that needs the smaller turn toward `direction` */
  const sideFor = (direction: Vector3, normal: Vector3): number => {
    const flat = direction.clone().addScaledVector(normal, -direction.dot(normal)).normalize();
    const current = facingFor(flat, normal, travelSide).dot(forward);
    return facingFor(flat, normal, -travelSide).dot(forward) > current + SIDE_MARGIN ? -travelSide : travelSide;
  };

  const wanted = new Vector3();
  const change = new Vector3();
  const before = new Vector3();
  const cross = new Vector3();
  const drive = (input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    wanted.set(input.x, 0, input.z).applyQuaternion(control);
    wanted.addScaledVector(up, -wanted.dot(up)).setLength(strength);
    if (!isCharging) turnSpeed = 0;
    if (strength > 0 && wanted.lengthSq() > 0) {
      const side = sideFor(wanted, up);
      if (side !== travelSide) leadWith(side);
      const heading = facingFor(wanted, up, travelSide);
      const difference = Math.atan2(cross.crossVectors(forward, heading).dot(up), forward.dot(heading));
      const limit = MathUtils.degToRad(movement.turnRate) * TICK;
      const turn = MathUtils.clamp(difference, -limit, limit);
      forward.applyAxisAngle(up, turn);
      turnSpeed = turn / TICK;
      orient();
    }
    velocity.addScaledVector(up, -velocity.dot(up));
    const pace = 1 - limp * (LIMP.steady + LIMP.lurch * (0.5 + 0.5 * Math.sin(2 * Math.PI * cycle)));
    change.copy(wanted).multiplyScalar(pace * (isSprinting ? movement.sprintSpeed : movement.speed)).sub(velocity).clampLength(0, movement.acceleration * TICK);
    velocity.add(change);
    before.copy(position);
    position.addScaledVector(velocity, TICK);
    surface.keepOutside(before, position, definition.stanceHeight * CLEARANCE);
  };

  const still: MoveInput = { x: 0, z: 0 };
  /** a creature charging without move input turns toward its aim */
  const aimInput = (): MoveInput => {
    if (chargeToward.lengthSq() > 0) {
      const wantedForward = chargeToward.clone().sub(position);
      wantedForward.addScaledVector(up, -wantedForward.dot(up));
      if (wantedForward.lengthSq() > 1e-4) {
        wantedForward.normalize();
        const side = sideFor(wantedForward, up);
        if (side !== travelSide) leadWith(side);
        wantedForward.copy(facingFor(wantedForward, up, travelSide));
        const angle = Math.atan2(new Vector3().crossVectors(forward, wantedForward).dot(up), forward.dot(wantedForward));
        const limit = MathUtils.degToRad(movement.turnRate) * TICK;
        forward.applyAxisAngle(up, MathUtils.clamp(angle, -limit, limit));
        turnSpeed = MathUtils.clamp(angle, -limit, limit) / TICK;
        orient();
      }
    }
    return still;
  };

  let lookAt: Vector3 | null = null;
  const lookTarget = new Vector3();
  const lookWay = new Vector3();
  let lookWait = 0;
  let isTurningToLook = false;
  /** a standing creature turns as a whole to what it looks at and steps around; sideways walkers use their eyes only */
  const turnToLook = (): void => {
    let angle = 0;
    if (lookAt && travelAngle === 0 && velocity.length() < 1e-3) {
      lookWay.subVectors(lookAt, position).addScaledVector(up, -lookWay.dot(up));
      if (lookWay.length() > definition.stanceHeight * LOOK_NEAR) {
        angle = Math.atan2(cross.crossVectors(forward, lookWay).dot(up), forward.dot(lookWay));
      }
    }
    lookWait = Math.abs(angle) > LOOK_START ? lookWait + TICK : 0;
    if (lookWait >= REACTION) isTurningToLook = true;
    if (Math.abs(angle) < LOOK_STOP) isTurningToLook = false;
    if (!isTurningToLook) return;
    const limit = MathUtils.degToRad(movement.turnRate) * TICK;
    const step = MathUtils.clamp(angle, -limit, limit);
    forward.applyAxisAngle(up, step);
    turnSpeed = step / TICK;
    orient();
  };

  const surfaceUp = new Vector3();
  const center = new Vector3();
  const tilt = new Quaternion();
  const identity = new Quaternion();
  /** Body pose from the planted feet: up follows their surfaces, height stays at stance height above them. */
  const align = (): void => {
    surfaceUp.set(0, 0, 0);
    center.set(0, 0, 0);
    let planted = 0;
    for (const leg of headLegs) {
      if (leg.state.isSwinging) continue;
      if (leg.isOnGround) {
        surfaceUp.add(leg.plantedNormal);
        center.add(leg.state.foot);
        planted++;
      } else if (leg.isLeading && !leg.hasGround) {
        // nothing under a leading leg: an outer edge, so tip over it
        surfaceUp.add(travelDirection());
      }
    }
    if (planted === 0 || surfaceUp.lengthSq() < 1e-6) return;
    center.divideScalar(planted);
    surfaceUp.normalize();
    const blend = 1 - Math.exp(-ALIGN_RATE * TICK);

    before.copy(up);
    tilt.setFromUnitVectors(before, surfaceUp);
    tilt.slerpQuaternions(identity, tilt.clone(), blend);
    up.applyQuaternion(tilt).normalize();
    forward.applyQuaternion(tilt);
    velocity.applyQuaternion(tilt);
    control.premultiply(tilt);
    if (up.y > FLOOR_UP) control.slerp(identity, blend);
    orient();

    const height = cross.subVectors(position, center).dot(up);
    before.copy(position);
    position.addScaledVector(up, (definition.stanceHeight - height) * blend);
    surface.keepOutside(before, position, definition.stanceHeight * CLEARANCE);
  };

  let mode: CreatureMode = 'attached';
  let jumpPath: JumpPath | null = null;
  let airTime = 0;
  const takeOff = new Quaternion();
  const touchDown = new Quaternion();
  const landingUp = new Vector3();
  const landingForward = new Vector3();
  const worldUp = new Vector3(0, 1, 0);
  const leftAxis = new Vector3(1, 0, 0);
  const forwardAxis = new Vector3(0, 0, 1);

  let isCharging = false;
  let power = 0;
  const chargeToward = new Vector3();
  const absorber = createAbsorber();
  const absorbed = new Vector3();
  /** latest move input, so a landing knows whether to run on */
  let isSteered = false;
  let isSprinting = false;
  const takeOffFeet = legs.map(() => new Vector3());
  /** a fall ended harder than it can take */
  let isHurt = false;
  const jumpSpeed = (share: number): number => (isSprinting ? movement.sprintJumpSpeed : movement.jumpSpeed) * MathUtils.lerp(MIN_POWER, 1, share) * balance.jump;

  /** where each leg will stand once the body has touched down */
  const landingFeet = legs.map(() => ({ point: new Vector3(), normal: new Vector3(), hasGround: false }));
  const plannedFor = new Vector3();
  let hasLandingFeet = false;
  const landingFrame = new Quaternion();
  const landingBody = new Vector3();
  const landingMount = new Vector3();
  const heading = new Vector3();
  /** frame with `normal` as up, facing `travel` along the surface */
  const frameOn = (normal: Vector3, travel: Vector3, out: Quaternion): Quaternion => {
    heading.copy(travel).addScaledVector(normal, -travel.dot(normal));
    if (heading.lengthSq() < 1e-6) heading.copy(forward).addScaledVector(normal, -forward.dot(normal));
    if (heading.lengthSq() < 1e-6) heading.set(0, 0, 1).addScaledVector(normal, -normal.z);
    heading.normalize();
    return out.setFromRotationMatrix(basis.makeBasis(side.crossVectors(normal, heading), normal, heading));
  };
  const sideways = new Quaternion();
  /** frame of a landing: the side that leads keeps leading along `travel` */
  const landingOn = (normal: Vector3, travel: Vector3, side: number, out: Quaternion): Quaternion =>
    frameOn(normal, travel, out).premultiply(sideways.setFromAxisAngle(normal, -side * travelAngle));
  /** looks for the footholds around a landing at `point`; returns how many legs find one */
  const findLandingFeet = (point: Vector3, normal: Vector3, frame: Quaternion): number => {
    landingBody.copy(point).addScaledVector(normal, definition.stanceHeight);
    return legs.filter((leg, i) => {
      const foot = landingFeet[i]!;
      const behind = leg.frame === 0 ? 0 : chain.offsets[leg.frame]!;
      landingMount.set(0, 0, -behind).applyQuaternion(frame).add(landingBody);
      reach.copy(leg.rest).applyQuaternion(frame);
      anchor.copy(leg.anchor).applyQuaternion(frame).add(landingMount);
      foot.hasGround = surface.findFoothold(
        landingMount, normal, reach, definition.stanceHeight, anchor, leg.span, foot.point, foot.normal,
      );
      return foot.hasGround;
    }).length;
  };

  /** the approach under way, its time, and whether a move key may break it off */
  let landing: { path: Approach; course: Vector3; time: number; isArmed: boolean } | null = null;
  const landingSpot = new Vector3();
  const course = new Vector3();
  /** nose up, halfway onto a ceiling */
  const rearing = new Quaternion();
  let isCeiling = false;
  /** the approach onto a surface point, if the legs find footholds there and the way is clear */
  const planLanding = (point: Vector3, normal: Vector3): Approach | null => {
    const flying = definition.flying;
    const surfaceNormal = normal.clone().normalize();
    if (!flying || !canHold(balance, surfaceNormal.y)) return null;
    const target = point.clone().addScaledVector(surfaceNormal, definition.stanceHeight);
    course.set(point.x - position.x, 0, point.z - position.z);
    if (course.lengthSq() < definition.stanceHeight ** 2) course.copy(forward);
    course.normalize();
    // head up on a wall; onto a ceiling the front legs catch first and the body swings up, facing back
    const ahead = surfaceNormal.y < -FLOOR_UP / 2 ? course.clone().negate() : Math.abs(surfaceNormal.y) < FLOOR_UP / 2 ? worldUp : course;
    hasLandingFeet = false;
    const side = sideFor(ahead, surfaceNormal);
    if (findLandingFeet(point, surfaceNormal, landingOn(surfaceNormal, ahead, side, landingFrame)) < legs.length * SUPPORT) return null;
    const clearance = definition.stanceHeight * CLEARANCE;
    return planApproach(surface, position, target, surfaceNormal, velocity.length(), flying.speed, clearance, flying.landingImpact);
  };
  const startLanding = (point: Vector3, normal: Vector3): boolean => {
    const path = planLanding(point, normal);
    if (!path) return false;
    landingUp.copy(normal).normalize();
    landingSpot.copy(point);
    isCeiling = landingUp.y < -FLOOR_UP / 2;
    leadWith(sideFor(isCeiling ? course.clone().negate() : course, landingUp));
    touchDown.copy(landingFrame);
    landingForward.set(0, 0, 1).applyQuaternion(touchDown);
    frameOn(course.clone().negate(), worldUp, rearing);
    takeOff.copy(orientation);
    landing = { path, course: course.clone(), time: 0, isArmed: !isSteered };
    return true;
  };
  let tried = 0;
  const offered = new Vector3();
  const offeredNormal = new Vector3();
  const flownInto = new Vector3();
  /** lands where it is flown to, if that surface can be landed on */
  const landWhereFlown = (wanted: Vector3): void => {
    if (airTime < RETRY || age - tried < RETRY || wanted.lengthSq() < 0.25) return;
    flownInto.copy(wanted).normalize();
    const reach = definition.stanceHeight * OFFER.heights + velocity.length() * OFFER.seconds;
    offered.copy(position).addScaledVector(flownInto, reach);
    if (!surface.cast(position, offered, offered, offeredNormal) || -flownInto.dot(offeredNormal) < INTO) return;
    tried = age;
    startLanding(offered, offeredNormal);
  };

  const planJump = (point: Vector3, normal: Vector3, share: number): JumpPath | null => {
    if (mode !== 'attached' || balance.isDowned || !canHold(balance, normal.clone().normalize().y)) return null;
    const target = point.clone().addScaledVector(normal, definition.stanceHeight);
    // the speed already made toward the target adds to the push of the legs
    const runUp = Math.max(0, velocity.dot(heading.subVectors(target, position).normalize()));
    const planned = planJumpPath(surface, position, target, jumpSpeed(share) + runUp, definition.stanceHeight * CLEARANCE);
    if (!planned) return null;
    const up = normal.clone().normalize();
    hasLandingFeet = false;
    const supported = findLandingFeet(point, up, landingOn(up, planned.velocity, sideFor(planned.velocity, up), landingFrame));
    return supported >= legs.length * SUPPORT ? planned : null;
  };

  /** Turns the control frame so that "toward `heading`" keeps meaning the same after a change of surface. */
  const carryControl = (heading: Vector3): void => {
    if (up.y > FLOOR_UP) {
      control.identity();
      return;
    }
    const flat = new Vector3(heading.x, 0, heading.z);
    if (flat.lengthSq() < 1e-6) return;
    flat.normalize();
    const world = new Matrix4().makeBasis(new Vector3().crossVectors(worldUp, flat), worldUp, flat);
    const ahead = travelDirection();
    const body = new Matrix4().makeBasis(new Vector3().crossVectors(up, ahead), up, ahead);
    control.setFromRotationMatrix(body.multiply(world.transpose()));
  };

  const takeToAir = (): void => {
    landing = null;
    for (const leg of legs) leg.isRaised = leg.isLate = false;
    mode = 'airborne';
    airTime = 0;
    turnSpeed = 0;
    isCharging = false;
    power = 0;
    absorber.release();
    hasLandingFeet = false;
    legs.forEach((leg, i) => takeOffFeet[i]!.copy(leg.state.foot));
    for (const leg of legs) {
      leg.state.isSwinging = true;
      leg.isOnGround = false;
    }
  };

  const jump = (point: Vector3, normal: Vector3, share = 1): boolean => {
    if (mode === 'flying') return startLanding(point, normal);
    const planned = planJump(point, normal, share);
    if (!planned) return false;
    jumpPath = planned;
    takeOff.copy(orientation);
    landingUp.copy(normal).normalize();
    // lead with the same side along the direction of travel on the landing surface
    const side = sideFor(planned.velocity, landingUp);
    landingOn(landingUp, planned.velocity, side, touchDown);
    leadWith(side);
    landingForward.set(0, 0, 1).applyQuaternion(touchDown);
    takeToAir();
    return true;
  };

  const cancelCharge = (): void => {
    isCharging = false;
    power = 0;
  };

  const release = (target?: { point: Vector3; normal: Vector3 } | null): void => {
    if (!isCharging) return;
    const share = power;
    cancelCharge();
    if (target && jump(target.point, target.normal, share)) return;
    // not enough power for the target, or none aimed at: leap as far as it carries, and let the fall find the ground
    const toward = target ? target.point.clone().sub(position) : travelDirection().clone();
    toward.addScaledVector(up, -toward.dot(up));
    if (toward.lengthSq() < 1e-6) toward.copy(travelDirection());
    velocity.add(toward.normalize().add(up).setLength(jumpSpeed(share) * 0.75));
    jumpPath = null;
    takeToAir();
  };

  /** push off the surface as for a jump, then fly */
  const takeFlight = (share: number): void => {
    velocity.addScaledVector(up, jumpSpeed(share) * TAKE_OFF);
    jumpPath = null;
    takeToAir();
    mode = 'flying';
    control.identity();
    // the level heading: the one on the floor, on a wall the way up it
    level.set(forward.x, 0, forward.z);
    if (level.lengthSq() < 0.1) level.set(-up.x, 0, -up.z);
    forward.copy(level.normalize());
  };

  /** off the surface, or out of the air: either way it falls from the pose it has */
  const letGo = (): void => {
    if (mode === 'airborne') return;
    if (mode === 'attached') velocity.addScaledVector(up, PUSH_OFF * pace);
    jumpPath = null;
    takeToAir();
  };

  /** holds the surface again; feet that reached their foothold stay there, `speed` is the impact along the normal */
  const land = (speed: number, travel: Vector3): void => {
    mode = 'attached';
    const impact = Math.min(1, speed / (HARD_LANDING * pace));
    // the speed along the surface carries into running, as long as the creature is steered
    velocity.copy(travel).addScaledVector(up, -travel.dot(up));
    if (isSteered) velocity.clampLength(0, isSprinting ? movement.sprintSpeed : movement.speed);
    else velocity.set(0, 0, 0);
    // what it does not run on with, the legs take up
    const lost = travel.clone().sub(velocity);
    lost.addScaledVector(up, -speed - lost.dot(up));
    absorber.hit(lost, definition.stanceHeight * CROUCH_DEPTH, MathUtils.lerp(...ABSORB_TIME, impact));
    unrest();
    chain.lower();
    legs.forEach((leg, i) => {
      const planned = landingFeet[i]!;
      // a leg of a node that is still coming down stays with it and steps down when it arrives
      const isRaised = chain.isLowering(leg.frame);
      if (isRaised) {
        const node = chain.nodes[leg.frame]!;
        leg.liftoff.subVectors(leg.state.foot, node.position).applyQuaternion(turned.copy(node.orientation).invert()).sub(leg.rest);
      }
      if (!isRaised && hasLandingFeet && planned.hasGround) {
        leg.foothold.copy(planned.point);
        leg.normal.copy(planned.normal);
        leg.hasGround = true;
        leg.state.foot.copy(planned.point);
        leg.plantedNormal.copy(planned.normal);
      }
      // a leg without foothold is not on the ground: it follows the body until it steps
      leg.isOnGround = !isRaised && hasLandingFeet && planned.hasGround;
      leg.state.isSwinging = false;
      leg.isRaised = isRaised;
    });
  };

  const rest = new Vector3();
  const offset = new Vector3();

  const down = new Vector3();
  const tucked = new Vector3();
  const touchPoint = new Vector3();
  const touchNormal = new Vector3();
  const nearNormal = new Vector3();
  const parabola = (time: number, out: Vector3): Vector3 => {
    out.copy(position).addScaledVector(velocity, time);
    out.y -= (GRAVITY * time * time) / 2;
    return out;
  };
  /** legs stretch from the jump pose to their footholds; `left` seconds remain until touch down */
  const poseLegs = (progress: number, left: number): void => {
    const lifted = liftBlend(airTime);
    const prepared = MathUtils.clamp(1 - left / PREPARE_TIME, 0, 1);
    legs.forEach((leg, i) => {
      const node = chain.nodes[leg.frame]!;
      airbornePose(leg.rest, airTime, progress, tucked, scale).applyQuaternion(node.orientation).add(node.position);
      leg.state.foot.lerpVectors(takeOffFeet[i]!, tucked, lifted);
      const planned = landingFeet[i]!;
      if (leg.frame === 0 && hasLandingFeet && planned.hasGround) {
        leg.state.foot.lerp(planned.point, MathUtils.smoothstep(prepared, 0, leg.isLeading ? LEADING_REACH : 1));
      }
    });
  };
  /** footholds for the landing, searched once and again if the landing spot moves */
  const prepare = (point: Vector3, normal: Vector3, frame: Quaternion): void => {
    if (hasLandingFeet && plannedFor.distanceTo(point) < definition.stanceHeight / 2) return;
    plannedFor.copy(point);
    findLandingFeet(point, normal, frame);
    hasLandingFeet = true;
  };
  const turnToward = (frame: Quaternion, share: number): void => {
    orientation.slerp(frame, Math.min(1, share));
    up.set(0, 1, 0).applyQuaternion(orientation);
    forward.set(0, 0, 1).applyQuaternion(orientation);
  };

  /** follows the planned arc; false once something else is in the way */
  const followJumpPath = (planned: JumpPath): boolean => {
    const left = planned.duration - airTime;
    const target = jumpPathPoint(planned, planned.duration, touchPoint);
    const ahead = senses.predictImpact((time, out) => jumpPathPoint(planned, airTime + time, out), Math.max(0, left));
    if (ahead && ahead.time < left - MIN_TURN_TIME && ahead.point.distanceTo(target) > definition.stanceHeight * 2) {
      velocity.copy(planned.velocity);
      velocity.y -= GRAVITY * airTime;
      hasLandingFeet = false;
      return false;
    }
    const progress = Math.min(1, airTime / planned.duration);
    jumpPathPoint(planned, progress * planned.duration, position);
    orientation.slerpQuaternions(takeOff, touchDown, MathUtils.smoothstep(progress, 0, 1));
    up.set(0, 1, 0).applyQuaternion(orientation);
    forward.set(0, 0, 1).applyQuaternion(orientation);
    chain.follow(TICK);
    if (left <= PREPARE_TIME) prepare(target.addScaledVector(landingUp, -definition.stanceHeight), landingUp, touchDown);
    poseLegs(progress, Math.max(0, left));
    if (progress === 1) {
      jumpPath = null;
      const arrival = planned.velocity.clone();
      arrival.y -= GRAVITY * planned.duration;
      forward.copy(landingForward);
      up.copy(landingUp);
      orient();
      land(Math.max(0, -arrival.dot(landingUp)), arrival);
      carryControl(planned.velocity);
    }
    return true;
  };

  const fall = (): void => {
    velocity.y -= GRAVITY * TICK;
    before.copy(position);
    position.addScaledVector(velocity, TICK);
    const height = definition.stanceHeight;
    const found = senses.predictImpact(parabola, FALL_HORIZON);
    let isNear = false;
    // what it cannot hold, it slides past
    const isPassed = found !== null && !canHold(balance, found.normal.y);
    if (found && !isPassed) {
      touchPoint.copy(found.point);
      touchNormal.copy(found.normal);
      isNear = true;
    }
    // a side hit: the body passes close to something its own path does not run into
    const distance = surface.awayFrom(position, nearNormal);
    if (distance !== null && canHold(balance, nearNormal.y) && distance <= height * CLEARANCE + velocity.length() * TICK) {
      touchNormal.copy(nearNormal);
      touchPoint.copy(position).addScaledVector(nearNormal, -distance);
      isNear = true;
    }
    // with a wall in the way of the probes, the floor beside it is looked for straight down
    if (!isNear && (isPassed || (distance !== null && !canHold(balance, nearNormal.y)))) {
      const ground = surface.groundBelow(position, height);
      if (ground !== null && position.y - ground <= height) {
        touchNormal.copy(worldUp);
        touchPoint.set(position.x, ground, position.z);
        isNear = true;
      }
    }
    let left = Infinity;
    // not the surface just left
    const approach = isNear ? -velocity.dot(touchNormal) : 0;
    if (approach > 0) {
      const above = down.subVectors(position, touchPoint).dot(touchNormal);
      left = Math.max(0, (above - height) / approach);
      frameOn(touchNormal, forward, landingFrame);
      if (left <= PREPARE_TIME) prepare(touchPoint, touchNormal, landingFrame);
    } else {
      hasLandingFeet = false;
    }
    if (left <= PREPARE_TIME) {
      turnToward(landingFrame, TICK / Math.max(left, MIN_TURN_TIME));
    } else {
      tilt.setFromUnitVectors(up, worldUp);
      tilt.slerpQuaternions(identity, tilt.clone(), 1 - Math.exp(-RIGHTING_RATE * TICK));
      up.applyQuaternion(tilt).normalize();
      forward.applyQuaternion(tilt);
      orient();
    }
    surface.keepOutside(before, position, height * CLEARANCE);
    chain.follow(TICK);
    poseLegs(0, left);
    if (left <= TICK) {
      // the body keeps its pose and the planted feet turn it the rest of the way
      if (approach > LIMP_IMPACT) isHurt = true;
      land(approach, velocity.clone());
      carryControl(travelDirection().clone());
    }
  };

  const wantedWay = new Vector3();
  const facingWay = new Vector3();
  const leaning = new Quaternion();
  const aloft = new Quaternion();
  const upright = new Quaternion();
  /** one step of the approach: onto the path, turning to the surface, the legs reaching out */
  const approach = (state: NonNullable<typeof landing>): void => {
    state.time += TICK;
    const { path, time } = state;
    const left = Math.max(0, path.duration - time);
    const ahead = senses.predictImpact((later, out) => path.at(time + later, out), left);
    if (ahead && ahead.time < left - MIN_TURN_TIME && ahead.point.distanceTo(landingSpot) > definition.stanceHeight * 2) {
      // something got into the way: stop and hover
      landing = null;
      velocity.set(0, 0, 0);
      return;
    }
    before.copy(position);
    path.at(time, position);
    velocity.subVectors(position, before).divideScalar(TICK);
    if (left > TURN_TIME) {
      frameOn(worldUp, state.course, upright);
      orientation.slerp(upright, 1 - Math.exp(-RIGHTING_RATE * TICK));
    } else if (isCeiling && left > TURN_TIME / 2) {
      orientation.slerp(rearing, Math.min(1, TICK / (left - TURN_TIME / 2 + TICK)));
    } else {
      orientation.slerp(touchDown, Math.min(1, TICK / (left + TICK)));
    }
    up.set(0, 1, 0).applyQuaternion(orientation);
    forward.set(0, 0, 1).applyQuaternion(orientation);
    chain.follow(TICK);
    if (left <= PREPARE_TIME) prepare(landingSpot, landingUp, touchDown);
    poseLegs(0, left);
    if (left > 0) return;
    landing = null;
    up.copy(landingUp);
    forward.copy(landingForward);
    orient();
    land(Math.max(path.touchSpeed, (definition.flying!.landingImpact ?? 0) * HARD_LANDING * pace), offset.set(0, 0, 0));
    carryControl(state.course);
  };

  const hover = (input: MoveInput): void => {
    airTime += TICK;
    const isKeyed = input.x !== 0 || input.z !== 0;
    if (landing) {
      // a key already held when the landing began does not break it off
      if (!isKeyed) landing.isArmed = true;
      if (!isKeyed || !landing.isArmed) {
        approach(landing);
        perception.body.distance = surface.distanceTo(position);
        return;
      }
      landing = null;
    }
    const climb = MathUtils.clamp(input.y ?? 0, -1, 1);
    wantedWay.set(input.x, climb, input.z).clampLength(0, 1);
    // the heading of the body may still point up or down after an approach that was broken off
    forward.y = 0;
    if (forward.lengthSq() < 1e-4) forward.set(0, 0, 1).applyQuaternion(orientation).setY(0);
    forward.normalize();
    if (input.facing) facingWay.set(input.facing.x, 0, input.facing.z);
    else facingWay.set(0, 0, 0);
    const { pitch, roll, isGliding: glides } = flyStep!({ position, velocity, forward }, wantedWay, input.isSprinting ?? false, TICK, facingWay);
    isGliding = glides;
    frameOn(worldUp, forward, aloft);
    // a negative turn about the left axis lifts the nose, a negative one about forward lowers the left side
    aloft.multiply(leaning.setFromAxisAngle(leftAxis, -pitch)).multiply(leaning.setFromAxisAngle(forwardAxis, -roll));
    orientation.slerp(aloft, 1 - Math.exp(-RIGHTING_RATE * TICK));
    up.set(0, 1, 0).applyQuaternion(orientation);
    chain.follow(TICK);
    poseLegs(0, Infinity);
    for (const foot of perception.feet) foot.isTouching = false;
    perception.ahead = perception.impact = null;
    perception.body.distance = surface.distanceTo(position);
    landWhereFlown(wantedWay);
  };

  const fly = (): void => {
    airTime += TICK;
    if (jumpPath && followJumpPath(jumpPath)) return;
    jumpPath = null;
    fall();
  };

  /** where the current jump or fall ends */
  const foresee = (): void => {
    for (const foot of perception.feet) foot.isTouching = false;
    perception.ahead = null;
    perception.body.distance = surface.distanceTo(position);
    const planned = jumpPath;
    perception.impact = planned
      ? senses.predictImpact(
          (time, out) => jumpPathPoint(planned, airTime + time, out),
          planned.duration - airTime,
          jumpPathPoint(planned, planned.duration, new Vector3()).addScaledVector(landingUp, -definition.stanceHeight * 1.5),
        )
      : senses.predictImpact(parabola, FALL_HORIZON);
  };

  /** asked again after a step through the air, which may have landed */
  const isAirborne = (): boolean => mode === 'airborne';

  /** ticks at rest, to space the looks at the feet */
  let restTicks = 0;
  const held = new Vector3();
  const heldNormal = new Vector3();
  const step = (): void => {
    const footSpeed = velocity.length() + Math.abs(turnSpeed) * footRadius;
    const isMoving = footSpeed > 1e-3;
    if (isMoving) unrest();
    // new swings only while moving or while a planted foot is out of place; running swings always finish
    // nothing of a resting creature moves, so its feet are only checked now and then for a world that changed
    const isResting = !isMoving && stillTime >= REST_AFTER;
    const isDue = !isResting || ++restTicks % REST_CHECK_TICKS === 0;
    const isStepping =
      isMoving ||
      (isDue && !balance.isDowned && legs.some((leg) => {
        if (leg.state.isSwinging || leg.settleSteps === 0) return false;
        probe(leg, 0, rest, 0);
        return leg.foothold.distanceTo(leg.state.foot) > SETTLE_DISTANCE * scale;
      }));
    // a foot out of place ends the rest
    if (isResting && isStepping) stillTime = 0;
    // stride and step height grow with the speed above walking pace, not with the key, so they never jump
    const sprinting = MathUtils.clamp(
      (velocity.length() - movement.speed) / Math.max(1e-6, movement.sprintSpeed - movement.speed), 0, 1,
    );
    const maxStride = MathUtils.lerp(gait.maxStride, gait.sprintStride, sprinting);
    const stepHeight = MathUtils.lerp(gait.stepHeight, gait.sprintStepHeight, sprinting);
    const cadence = cadenceFor({ ...walking, maxStride }, footSpeed);
    if (isStepping || legs.some(({ state }) => state.isSwinging)) cycle += cadence * TICK;

    for (const leg of legs) {
      const { state } = leg;
      const node = chain.nodes[leg.frame]!;
      const phase = swingProgress(walking, cycle, leg.phase);
      // a late foot finishes its swing before the cycle counts for it again
      const progress = leg.isLate ? null : phase;
      if (leg.isRaised) {
        if (chain.isLowering(leg.frame)) {
          // from the jump pose to the standing one, riding on the descending node
          leg.liftoff.multiplyScalar(Math.exp(-RAISED_RATE * TICK));
          state.foot.copy(leg.rest).add(leg.liftoff).applyQuaternion(node.orientation).add(node.position);
          continue;
        }
        leg.isRaised = false;
        // down: take the ground under the foot
        probe(leg, 0, rest, 0);
        state.foot.copy(leg.foothold);
        leg.plantedNormal.copy(leg.normal);
        leg.isOnGround = leg.hasGround;
        continue;
      }
      // a swing only starts at its beginning, so no foot jumps into the middle of an arc
      const starts =
        !state.isSwinging && isStepping && (isMoving || leg.settleSteps > 0) && progress !== null && progress <= (cadence * TICK) / walking.swingFraction;
      if (starts) {
        state.isSwinging = true;
        if (!isMoving) leg.settleSteps--;
        rest.copy(leg.rest).applyQuaternion(node.orientation).add(node.position);
        leg.liftoff.subVectors(state.foot, rest).applyQuaternion(turned.copy(node.orientation).invert());
      }
      if (!state.isSwinging) {
        // a foot without ground, or left out of reach by the body, lets go and travels with the body until it steps
        anchor.copy(leg.anchor).applyQuaternion(node.orientation).add(node.position);
        if (!leg.isOnGround || anchor.distanceTo(state.foot) > leg.span) {
          leg.isOnGround = false;
          rest.copy(leg.rest).applyQuaternion(node.orientation).add(node.position);
          state.foot.add(change.subVectors(rest, state.foot).clampLength(0, (RETARGET_SPEED * pace + 2 * velocity.length()) * TICK));
        }
        continue;
      }

      const t = progress ?? 1;
      const remaining = ((1 - t) * walking.swingFraction) / cadence;
      const stance = (1 - walking.swingFraction) / cadence;
      // land ahead of the rest point by half of what the body will travel during the stance
      held.copy(leg.foothold);
      heldNormal.copy(leg.normal);
      const hadGround = leg.hasGround;
      probe(leg, remaining, rest, stance / 2);
      // late in a swing the foot stays with its surface: a foothold that switches to another one is ignored
      if (
        t > COMMITTED &&
        hadGround &&
        (Math.abs(held.dot(node.up) - leg.foothold.dot(node.up)) > definition.stanceHeight / 2 ||
          heldNormal.dot(leg.normal) < OTHER_SURFACE) &&
        anchor.distanceTo(held) <= leg.span
      ) {
        leg.foothold.copy(held);
        leg.normal.copy(heldNormal);
        leg.hasGround = true;
      }
      if (starts) leg.swingEnd.copy(leg.foothold);
      else {
        const share = Math.max(1 - Math.exp(-RETARGET_RATE * TICK), TICK / (remaining + TICK));
        const most = (RETARGET_SPEED * pace + 2 * velocity.length()) * TICK;
        leg.swingEnd.add(change.subVectors(leg.foothold, leg.swingEnd).multiplyScalar(share).clampLength(0, most));
      }
      // the arc is blended relative to the body, so a swinging foot never trails behind a fast creature
      const blend = MathUtils.smoothstep(t, 0, 1);
      offset
        .subVectors(leg.swingEnd, rest)
        .applyQuaternion(turned.invert())
        .lerp(leg.liftoff, 1 - blend)
        .applyQuaternion(node.orientation);
      state.foot.copy(leg.rest).applyQuaternion(node.orientation).add(node.position).add(offset);
      // squared: it leaves the ground and comes down onto it at no speed
      state.foot.addScaledVector(node.up, Math.sin(Math.PI * t) ** 2 * stepHeight);
      leg.isLate = progress === null && leg.swingEnd.distanceTo(leg.foothold) > SETTLE_DISTANCE * scale;
      if (progress === null && !leg.isLate) {
        state.foot.copy(leg.swingEnd);
        leg.plantedNormal.copy(leg.normal);
        leg.isOnGround = leg.hasGround;
        state.isSwinging = false;
      }
    }
  };

  const clearance = createBodyClearance(definition.body, surface, scale);
  const target = new Vector3();
  const inverse = new Quaternion();
  const lean = new Quaternion();
  const rolled = new Quaternion();
  const stalkGaze = createGaze();
  const turn = new Quaternion();
  const axis = new Vector3();
  const seen = new Vector3();
  const gazeToward = (): void => {
    const isLooking = lookAt !== null && mode === 'attached';
    if (isLooking) {
      seen.subVectors(lookAt!, current.bodyNodes[0]!).applyQuaternion(inverse.copy(current.bodyOrientations[0]!).invert());
    }
    stalkGaze.update(isLooking ? seen : null, TICK);
  };
  /** tips an eye stalk, in body space, from its mount toward the gaze */
  const leanStalk = (points: Vector3[]): void => {
    if (!lookAt || mode !== 'attached') return;
    // tipping about this axis moves the upper end toward the yaw of the gaze
    turn.setFromAxisAngle(axis.set(Math.cos(stalkGaze.yaw), 0, -Math.sin(stalkGaze.yaw)), STALK_LEAN);
    for (const point of points.slice(1)) point.sub(points[0]!).applyQuaternion(turn).add(points[0]!);
  };
  /** a stump goes through the motions of the whole leg and jerks up and down on top, wildly right after the cut */
  const twitch = ({ chain: { side, heading, mount }, cutAt, state: { points } }: Leg): void => {
    const theta = side * MathUtils.degToRad(heading);
    const amount = TWITCH.rest + TWITCH.fresh * Math.exp(-(age - cutAt) * TWITCH.calm);
    const beat = Math.sin(2 * Math.PI * TWITCH.rate * age + theta * 5) * Math.sin(age * 3.1 + theta * 2);
    turn.setFromAxisAngle(axis.set(Math.cos(theta), 0, -Math.sin(theta)), amount * beat);
    for (const point of points.slice(1)) point.sub(mount).applyQuaternion(turn).add(mount);
  };
  /** 0..1, how far the threat posture is taken */
  let threat = 0;
  const solve = (): void => {
    const isThreatened =
      lookAt !== null &&
      mode === 'attached' &&
      !isSteered &&
      lookAt.distanceTo(position) < definition.body[0]!.size[0] * THREAT_NEAR;
    threat += ((isThreatened ? 1 : 0) - threat) * Math.min(1, THREAT_RATE * TICK);
    // ease in, so the body sinks quickly and then tenses the last bit
    const crouch = isCharging ? 1 - (1 - power) ** 2 : 0;
    const dip = definition.stanceHeight * CROUCH_DEPTH * crouch;
    absorber.offset(absorbed);
    const share = 1 - Math.exp(-SAG_RATE * TICK);
    const isHeld = mode === 'attached';
    // lying, the belly of the lead node rests on the ground
    const lying = Math.max(0, 1 - definition.body[0]!.size[1] / 2 / definition.stanceHeight);
    sag.roll += ((isHeld ? balance.roll : 0) - sag.roll) * share;
    sag.pitch += ((isHeld ? balance.pitch : 0) - sag.pitch) * share;
    sag.drop += ((isHeld ? (balance.isDowned ? Math.max(lying, balance.drop) : balance.drop) : 0) - sag.drop) * share;
    lean.setFromAxisAngle(leftAxis, sag.pitch - CROUCH_LEAN * crouch).multiply(rolled.setFromAxisAngle(forwardAxis, sag.roll));
    current.orientation.copy(orientation).multiply(lean);
    chain.nodes.forEach((node, i) => {
      const shown = current.bodyOrientations[i]!.copy(node.orientation);
      if (chain.isRigid[i]) {
        shown.multiply(lean);
        const { rise = 0, slope = 0 } = definition.body[i]!;
        current.bodyNodes[i]!.set(0, rise, -chain.offsets[i]!).applyQuaternion(shown).add(position);
        // a negative turn about the left axis lifts the front
        if (slope) shown.multiply(rolled.setFromAxisAngle(leftAxis, -MathUtils.degToRad(slope)));
      } else {
        current.bodyNodes[i]!.copy(node.position);
      }
      current.bodyNodes[i]!.addScaledVector(node.up, -dip - sag.drop * definition.stanceHeight).add(absorbed);
    });
    gazeToward();
    clearance.solve(
      current.bodyNodes.map((position, i) => ({ position, orientation: current.bodyOrientations[i]! })),
      chain.nodes[0]!.up,
      TICK,
    );
    for (const leg of legs) {
      const node = current.bodyNodes[leg.state.bodyNode]!;
      const shown = current.bodyOrientations[leg.state.bodyNode]!;
      target.subVectors(leg.state.foot, node).applyQuaternion(inverse.copy(shown).invert());
      solveLeg(leg.chain, target, leg.angles, leg.state.points);
      if (leg.state.segmentCount < leg.chain.segments.length) twitch(leg);
      for (const point of leg.state.points) point.applyQuaternion(shown).add(node);
    }
    wings?.update(TICK, mode === 'flying' || (mode === 'attached' && isCharging && power >= 1), mode === 'flying' && !landing && isGliding);
    // the rear goes in and out; legs do not hang on it
    const last = definition.body.length - 1;
    if (wings?.pumping) {
      const reach = definition.body[last]!.size[2] * PUMP * wings.pumping;
      current.bodyNodes[last]!.add(seen.set(0, 0, -reach).applyQuaternion(current.bodyOrientations[last]!));
    }
    caseList.forEach(({ definition: { bodyNode }, mount, orientation }, i) => {
      const node = current.bodyOrientations[bodyNode]!;
      current.wingCases[i]!.position.copy(mount).applyQuaternion(node).add(current.bodyNodes[bodyNode]!);
      current.wingCases[i]!.orientation.copy(node).multiply(orientation);
    });
    wingList.forEach((wing, i) => {
      const { bodyNode } = wing.definition;
      const place = (point: Vector3, j: number, from: readonly Vector3[]): void => {
        point.copy(from[j]!).applyQuaternion(current.bodyOrientations[bodyNode]!).add(current.bodyNodes[bodyNode]!);
      };
      const posed = current.wings[i]!;
      posed.blur = wing.blur;
      posed.points.forEach((point, j) => place(point, j, wing.points));
      posed.samples.forEach((sample, k) => sample.forEach((point, j) => place(point, j, wing.samples[k]!)));
    });
    appendages.forEach((appendage, i) => {
      const index = appendage.definition.bodyNode;
      const { points } = current.appendages[i]!;
      computeAppendagePoints(appendage, age, cycle, crouch, threat, points);
      if (appendage.definition.tip === 'eye') leanStalk(points);
      for (const point of points) point.applyQuaternion(current.bodyOrientations[index]!).add(current.bodyNodes[index]!);
      clearance.solveChain(
        points,
        nodeThicknesses(appendage.definition),
        chain.nodes[0]!.up,
      );
    });
  };

  orient();
  chain.reset();
  for (const leg of legs) {
    probe(leg, 0, rest, 0);
    leg.state.foot.copy(leg.foothold);
    leg.plantedNormal.copy(leg.normal);
    leg.isOnGround = leg.hasGround;
  }
  solve();

  const previous = createPose(definition.body.length, states, segmentCounts, wingList, caseList.length);
  const pose = createPose(definition.body.length, states, segmentCounts, wingList, caseList.length);
  copyPose(previous, current);
  copyPose(pose, current);

  const update = (dt: number, input: MoveInput = { x: 0, z: 0 }): void => {
    pending += Math.min(dt, MAX_FRAME);
    isSteered = Math.hypot(input.x, input.z) > 0;
    isSprinting = input.isSprinting ?? false;
    while (pending >= TICK) {
      copyPose(previous, current);
      perception.rays.length = 0;
      age += TICK;
      surface.record(isDebug ? perception.rays : null);
      absorber.step(TICK);
      if (mode === 'airborne') {
        fly();
        perception.impact = null;
        if (isAirborne()) foresee();
      } else if (mode === 'flying') {
        hover(input);
      } else if (isCharging && flyStep && wings?.preparation === 1) {
        takeFlight(power);
      } else {
        perception.impact = null;
        if (isCharging) power = Math.min(1, power + TICK / movement.chargeTime);
        drive(balance.isDowned ? still : isCharging && !isSteered ? aimInput() : input);
        if (!balance.isDowned && !isCharging && !isSteered) turnToLook();
        else isTurningToLook = false;
        chain.follow(TICK);
        feel();
        step();
        // a resting body keeps its pose, so it cannot tip back and forth on its own
        stillTime = legs.some(({ state }) => state.isSwinging) ? 0 : stillTime + TICK;
        if (stillTime < REST_AFTER) align();
        watch();
        perception.body.distance = surface.distanceTo(position);
        if (perception.body.distance > definition.stanceHeight * DETACH) {
          jumpPath = null;
          takeToAir();
        } else if (!canHold(balance, up.y)) letGo();
      }
      surface.record(null);
      solve();
      pending -= TICK;
    }
    blendPose(pose, previous, current, pending / TICK);
  };

  const shift = (x: number, z: number): void => {
    const move = new Vector3(-x, 0, -z);
    const posed = [current, previous, pose].flatMap((p) => [
      ...p.bodyNodes,
      ...p.legs.flatMap((leg) => [leg.foot, ...leg.points]),
      ...p.appendages.flatMap(({ points }) => points),
      ...p.wingCases.map(({ position }) => position),
      ...p.wings.flatMap(({ points, samples }) => [...points, ...samples.flat()]),
    ]);
    // `current.legs` shares its vectors with the leg states, so each vector is moved once
    const points = new Set([position, ...posed, ...legs.flatMap((leg) => [leg.foothold, leg.swingEnd]), ...takeOffFeet, plannedFor, ...landingFeet.map((foot) => foot.point)]);
    if (jumpPath) points.add(jumpPath.from);
    for (const point of landing?.path.points ?? []) points.add(point);
    points.add(landingSpot);
    if (perception.ahead) points.add(perception.ahead.point);
    if (perception.impact) points.add(perception.impact.point);
    for (const ray of perception.rays) points.add(ray.from).add(ray.to);
    if (chargeToward.lengthSq() > 0) points.add(chargeToward);
    if (lookAt) points.add(lookAt);
    for (const point of points) point.add(move);
    chain.shift(x, z);
  };

  const setSegmentCount = (i: number, count: number): void => {
    for (const each of [current, previous, pose]) each.legs[i]!.segmentCount = count;
  };
  const sever = (i: number, segment: number): SeveredPiece | null => {
    const leg = legs.at(i);
    const to = leg?.state.segmentCount ?? 0;
    if (!leg || i < 0 || segment < 0 || segment >= to) return null;
    const points = pose.legs[i]!.points.slice(segment, to + 1).map((point) => point.clone());
    setSegmentCount(i, segment);
    leg.cutAt = age;
    adapt();
    return { leg: i, from: segment, to, points };
  };
  const heal = (): void => {
    legs.forEach((leg, i) => setSegmentCount(i, leg.chain.segments.length));
    adapt();
  };

  return {
    definition,
    pose,
    takeImpact: () => {
      const was = isHurt;
      isHurt = false;
      return was;
    },
    hit: (origin, direction, margin) => hitLegs(definition, pose, origin, direction, margin),
    sever,
    heal,
    perception,
    setDebug: (isOn) => {
      isDebug = isOn;
      if (!isOn) perception.rays.length = 0;
    },
    update,
    shift,
    get mode() {
      return mode;
    },
    get isDowned() {
      return balance.isDowned;
    },
    get power() {
      return power;
    },
    get preparation() {
      return wings?.preparation ?? 0;
    },
    charge: (toward) => {
      if (mode !== 'attached' || balance.isDowned) return;
      isCharging = true;
      if (toward) chargeToward.copy(toward);
      else chargeToward.set(0, 0, 0);
    },
    release,
    cancelCharge,
    look: (toward) => {
      lookAt = toward ? lookTarget.copy(toward) : null;
    },
    canJump: (point, normal) =>
      mode === 'flying' ? planLanding(point, normal) !== null : planJump(point, normal, isCharging ? power : 1) !== null,
    jump,
    letGo,
  };
}
