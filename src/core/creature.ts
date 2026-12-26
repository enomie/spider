import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Vector3 } from 'three';
import { validateDefinition, type CreatureDefinition } from '../shared/creature-definition';
import { cadenceFor, swingProgress } from './gait';
import { solveLeg, type LegChain } from './leg-solver';

export const TICK = 1 / 120;
/** longest frame that is simulated; anything longer is dropped instead of catching up */
const MAX_FRAME = 0.1;
/** ray casts start this far above the start height and end as far below it */
const RAY_REACH = 10;
/** a standing creature steps until every foot is this close to its rest point */
const SETTLE_DISTANCE = 0.08;
const UP = new Vector3(0, 1, 0);

export interface LegPose {
  bodyNode: number;
  /** world positions from mount to foot */
  points: Vector3[];
  /** where the foot is meant to be; the last point follows it as far as the joint ranges allow */
  foot: Vector3;
  isSwinging: boolean;
}

export interface CreaturePose {
  /** radians, 0 = +z */
  heading: number;
  bodyNodes: Vector3[];
  legs: LegPose[];
}

/** Wanted movement on the ground in world space; length 0..1 sets the share of top speed. */
export interface MoveInput {
  x: number;
  z: number;
}

export interface Creature {
  readonly definition: CreatureDefinition;
  /** interpolated between ticks, for drawing */
  readonly pose: CreaturePose;
  update(dt: number, input?: MoveInput): void;
}

export interface CreatureOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: CreatureDefinition;
  position?: Vector3;
  heading?: number;
}

interface Leg {
  chain: LegChain;
  reach: number;
  phase: number;
  angles: number[];
  /** foot position at liftoff, relative to the rest point, in the body frame */
  liftoff: Vector3;
  liftoffHeight: number;
  state: LegPose;
}

const createPose = (bodyCount: number, legs: readonly LegPose[], heading: number): CreaturePose => ({
  heading,
  bodyNodes: Array.from({ length: bodyCount }, () => new Vector3()),
  legs: legs.map((leg) => ({
    ...leg,
    foot: leg.foot.clone(),
    points: leg.points.map((point) => point.clone()),
  })),
});

/** Writes the blend of two poses into `out`. */
function blendPose(out: CreaturePose, from: CreaturePose, to: CreaturePose, t: number): void {
  const turn = MathUtils.euclideanModulo(to.heading - from.heading + Math.PI, 2 * Math.PI) - Math.PI;
  out.heading = from.heading + turn * t;
  out.bodyNodes.forEach((node, i) => node.lerpVectors(from.bodyNodes[i]!, to.bodyNodes[i]!, t));
  out.legs.forEach((leg, i) => {
    const a = from.legs[i]!;
    const b = to.legs[i]!;
    // a blend that still contains part of a swing counts as swinging
    leg.isSwinging = a.isSwinging || b.isSwinging;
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

  const position = options.position?.clone() ?? new Vector3();
  const velocity = new Vector3();
  let heading = options.heading ?? 0;
  let turnSpeed = 0;
  let cycle = 0;
  let pending = 0;

  const legs: Leg[] = definition.legs.flatMap((pair) =>
    ([1, -1] as const).map((side, i) => {
      const [x, y, z] = pair.mount;
      return {
        chain: { mount: new Vector3(x * side, y, z), side, heading: pair.heading, segments: pair.segments },
        reach: pair.reach,
        phase: pair.phase[i]!,
        angles: [],
        liftoff: new Vector3(),
        liftoffHeight: 0,
        state: {
          bodyNode: pair.bodyNode,
          points: Array.from({ length: pair.segments.length + 1 }, () => new Vector3()),
          foot: new Vector3(),
          isSwinging: false,
        },
      };
    }),
  );
  /** distance of the outermost foot from the body, for the foot speed while turning */
  const footRadius = Math.max(0, ...legs.map((leg) => leg.reach + Math.hypot(leg.chain.mount.x, leg.chain.mount.z)));

  let behind = 0;
  const offsets = definition.body.map(({ spacing }) => -(behind += spacing));

  const states = legs.map((leg) => leg.state);
  const current = createPose(definition.body.length, states, heading);
  current.legs = states;

  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const castDown = (point: Vector3): Vector3 => {
    ray.origin.x = point.x;
    ray.origin.y = position.y + RAY_REACH;
    ray.origin.z = point.z;
    const hit = world.castRay(ray, 2 * RAY_REACH, true);
    point.y = hit ? ray.origin.y - hit.timeOfImpact : position.y;
    return point;
  };

  /** rest point of a leg on the ground, `ahead` seconds from now at the current movement */
  const restPoint = (leg: Leg, ahead: number, out: Vector3): Vector3 => {
    const theta = leg.chain.side * MathUtils.degToRad(leg.chain.heading);
    out.set(Math.sin(theta) * leg.reach, 0, Math.cos(theta) * leg.reach).add(leg.chain.mount);
    out.z += offsets[leg.state.bodyNode]!;
    return out.applyAxisAngle(UP, heading + turnSpeed * ahead).add(position).addScaledVector(velocity, ahead);
  };

  const wanted = new Vector3();
  const change = new Vector3();
  const drive = (input: MoveInput): void => {
    wanted.set(input.x, 0, input.z).clampLength(0, 1);
    turnSpeed = 0;
    if (wanted.lengthSq() > 0) {
      const target = Math.atan2(wanted.x, wanted.z);
      const difference = MathUtils.euclideanModulo(target - heading + Math.PI, 2 * Math.PI) - Math.PI;
      const limit = MathUtils.degToRad(movement.turnRate) * TICK;
      const turn = MathUtils.clamp(difference, -limit, limit);
      heading += turn;
      turnSpeed = turn / TICK;
    }
    change.copy(wanted).multiplyScalar(movement.speed).sub(velocity).clampLength(0, movement.acceleration * TICK);
    velocity.add(change);
    position.addScaledVector(velocity, TICK);
  };

  const rest = new Vector3();
  const landing = new Vector3();
  const offset = new Vector3();
  const step = (): void => {
    const footSpeed = velocity.length() + Math.abs(turnSpeed) * footRadius;
    // new swings only while moving or while a planted foot is out of place; running swings always finish
    const isStepping =
      footSpeed > 1e-3 ||
      legs.some(
        ({ state }, i) =>
          !state.isSwinging && restPoint(legs[i]!, 0, rest).setY(state.foot.y).distanceTo(state.foot) > SETTLE_DISTANCE,
      );
    const cadence = cadenceFor(gait, footSpeed);
    if (isStepping || legs.some(({ state }) => state.isSwinging)) cycle += cadence * TICK;

    for (const leg of legs) {
      const { state } = leg;
      const progress = swingProgress(gait, cycle, leg.phase);
      // a swing only starts at its beginning, so no foot jumps into the middle of an arc
      const starts = !state.isSwinging && isStepping && progress !== null && progress <= (cadence * TICK) / gait.swingFraction;
      if (starts) {
        state.isSwinging = true;
        leg.liftoff.subVectors(state.foot, restPoint(leg, 0, rest)).applyAxisAngle(UP, -heading);
        leg.liftoffHeight = state.foot.y;
      }
      if (!state.isSwinging) continue;

      const t = progress ?? 1;
      const remaining = ((1 - t) * gait.swingFraction) / cadence;
      const stance = (1 - gait.swingFraction) / cadence;
      // land ahead of the rest point by half of what the body will travel during the stance
      castDown(restPoint(leg, remaining, landing).addScaledVector(velocity, stance / 2));
      // the arc is blended relative to the body, so a swinging foot never trails behind a fast creature
      const blend = MathUtils.smoothstep(t, 0, 1);
      offset
        .subVectors(landing, restPoint(leg, remaining, rest))
        .applyAxisAngle(UP, -(heading + turnSpeed * remaining))
        .lerp(leg.liftoff, 1 - blend)
        .applyAxisAngle(UP, heading);
      restPoint(leg, 0, state.foot).add(offset);
      state.foot.y = MathUtils.lerp(leg.liftoffHeight, landing.y, blend) + Math.sin(Math.PI * t) * gait.stepHeight;
      if (progress === null) {
        state.foot.copy(landing);
        state.isSwinging = false;
      }
    }
  };

  const target = new Vector3();
  const solve = (): void => {
    let height = 0;
    let planted = 0;
    for (const { state } of legs) {
      if (state.isSwinging) continue;
      height += state.foot.y;
      planted++;
    }
    height = planted > 0 ? height / planted : position.y;

    current.heading = heading;
    current.bodyNodes.forEach((node, i) => {
      node.set(0, 0, offsets[i]!).applyAxisAngle(UP, heading).add(position);
      node.y = height + definition.stanceHeight;
    });

    for (const leg of legs) {
      const node = current.bodyNodes[leg.state.bodyNode]!;
      target.subVectors(leg.state.foot, node).applyAxisAngle(UP, -heading);
      solveLeg(leg.chain, target, leg.angles, leg.state.points);
      for (const point of leg.state.points) point.applyAxisAngle(UP, heading).add(node);
    }
  };

  for (const leg of legs) castDown(restPoint(leg, 0, leg.state.foot));
  solve();

  const previous = createPose(definition.body.length, states, heading);
  const pose = createPose(definition.body.length, states, heading);
  copyPose(previous, current);
  copyPose(pose, current);

  const update = (dt: number, input: MoveInput = { x: 0, z: 0 }): void => {
    pending += Math.min(dt, MAX_FRAME);
    while (pending >= TICK) {
      copyPose(previous, current);
      drive(input);
      step();
      solve();
      pending -= TICK;
    }
    blendPose(pose, previous, current, pending / TICK);
  };

  return { definition, pose, update };
}
