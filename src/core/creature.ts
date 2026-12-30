import { Vector3 } from 'three';
import { MAX_FRAME, TICK } from '../shared/constants';
import { canHold } from './balance';
import { airLimits, turnAirBody } from './air-body';
import { toCreatureLimbBody } from './creature-ragdoll';
import { createCreatureTakeover } from './creature/takeover';
import { hitLegs } from './severing';
import type { MoveInput } from './move-input';
import { createResolver } from './resolver';
import { createAirborne } from './creature/airborne';
import { createCondition } from './creature/condition';
import { createHeadroom, stepDuck } from './duck';
import { createContext, DUCK, FLOOR_UP, still } from './creature/context';
import { createFalling } from './creature/falling';
import { createFlight } from './creature/flight';
import { createJumping } from './creature/jumping';
import { blendPose, copyPose, createPose } from './creature/pose';
import { unrest } from './creature/legs';
import { createPresentation } from './creature/presentation';
import { createProbe } from './creature/probe';
import { createSteering } from './creature/steering';
import { createStepping, REST_AFTER } from './creature/stepping';
import type { Creature, CreatureOptions, CreaturePose } from './creature/types';

export { TICK };
export type { MoveInput };
export type { Creature, CreatureMode, CreatureOptions, CreaturePerception, CreaturePose, LegPose } from './creature/types';

/** with no surface this close to the body there is nothing to hold, in stance heights */
const DETACH = 3;
/** a landing turn this close is done, radians */
const SETTLED = 0.05;

export function createCreature(options: CreatureOptions): Creature {
  const ctx = createContext(options);
  const { definition, movement, surface, senses, position, up, velocity, chain, legs, appendages, wings, flyStep, perception, absorber } = ctx;
  const { landingSpot, chargeToward } = ctx;

  const states = legs.map((leg) => leg.state);
  const segmentCounts = appendages.map((appendage) => appendage.segments.length);
  const wingList = wings?.wings ?? [];
  const caseList = wings?.cases ?? [];
  const emptyPose = (): CreaturePose => createPose(definition.body.length, states, segmentCounts, wingList, caseList.length);
  const current = emptyPose();
  current.legs = states;

  const prober = createProbe(ctx);
  const steering = createSteering(ctx);
  const stepping = createStepping(ctx, prober);
  const air = createAirborne(ctx, prober);
  const flight = createFlight(ctx, prober, steering, air);
  const jumping = createJumping(ctx, prober, steering, air, flight);
  const falling = createFalling(ctx, steering, air, jumping);
  const { solve } = createPresentation(ctx, current);

  steering.orient();
  chain.reset();
  stepping.plant();
  solve();
  /** its highest point over the ground as posed, of the trunk or of the legs too */
  const topOf = (withLegs: boolean): number => {
    const trunk = current.bodyNodes.map((node, i) => node.y + definition.body[i]!.size[1] / 2);
    const legPoints = withLegs ? current.legs.flatMap((leg) => leg.points.map((point) => point.y)) : [];
    return Math.max(...trunk, ...legPoints) - (position.y - definition.stanceHeight);
  };
  const high = topOf(true);
  ctx.headroom = { low: topOf(false) - definition.stanceHeight * DUCK.depth, high };
  const isBlockedAt = createHeadroom(surface);
  const spots = current.bodyNodes.map(() => new Vector3());
  const isCovered = (): boolean =>
    isBlockedAt(
      spots.map((spot, i) => spot.copy(current.bodyNodes[i]!).setY(position.y - definition.stanceHeight)),
      ctx.headroom.low, ctx.headroom.high,
    );
  const limbBody = toCreatureLimbBody(definition, current);
  ctx.airLimits = airLimits(limbBody.segments, limbBody.trunk);
  const resolver = definition.isSolid ? createResolver(options.rapier, options.world, definition, current, legs, options.isGround) : null;
  /** off from leaving the floor until it walks on it again: what a landing or a fall leaves is not resolved yet */
  let isResolving = true;
  /** the last step of every tick; what it pushes the body by, the movement takes in */
  const resolve = (): void => {
    if (!resolver) return;
    // so far only walking and standing on the floor with whole legs, see `UNIFICATION.md`
    const isOnFoot =
      ctx.mode === 'attached' && ctx.up.y > FLOOR_UP && !ctx.isCharging && !ctx.balance.isDowned &&
      legs.every(({ state, chain }) => state.segmentCount === chain.segments.length);
    isResolving = isOnFoot && (isResolving || ctx.isSteered);
    if (!isResolving) return resolver.reset();
    const push = resolver.resolve(ctx.up);
    if (push.lengthSq() === 0) return;
    position.add(push);
    const into = velocity.dot(push) / push.lengthSq();
    if (into < 0) velocity.addScaledVector(push, -into);
  };

  const previous = emptyPose();
  const pose = emptyPose();
  copyPose(previous, current);
  copyPose(pose, current);
  const condition = createCondition(ctx, pose, [current, previous, pose], jumping.cancelCharge);
  /** from the pose it got up in to the one of the movement */
  let takeover: ReturnType<typeof createCreatureTakeover> | null = null;

  let pending = 0;
  let isDebug = false;
  const direction = new Vector3();
  const watch = (): void => {
    const speed = velocity.length();
    perception.ahead =
      speed > 1e-3
        ? senses.lookAhead(position, up, direction.copy(velocity).divideScalar(speed), speed, definition.stanceHeight)
        : null;
  };

  /** asked again after a step through the air, which may have landed */
  const isAirborne = (): boolean => ctx.mode === 'airborne';

  const update = (dt: number, input: MoveInput = { x: 0, z: 0 }): void => {
    pending += Math.min(dt, MAX_FRAME);
    ctx.isSteered = Math.hypot(input.x, input.z) > 0;
    ctx.isSprinting = input.isSprinting ?? false;
    while (pending >= TICK) {
      copyPose(previous, current);
      perception.rays.length = 0;
      ctx.age += TICK;
      surface.record(isDebug ? perception.rays : null);
      absorber.step(TICK);
      if (ctx.mode === 'airborne') {
        falling.fly();
        perception.impact = null;
        if (isAirborne()) falling.foresee();
      } else if (ctx.mode === 'flying') {
        ctx.duck = 0;
        flight.hover(input);
      } else if (ctx.isCharging && flyStep && wings?.preparation === 1) {
        air.takeFlight(ctx.power);
      } else {
        perception.impact = null;
        stepDuck(ctx, DUCK.rate, TICK, isCovered);
        if (ctx.isCharging) ctx.power = Math.min(1, ctx.power + TICK / movement.chargeTime);
        steering.drive(ctx.balance.isDowned ? still : ctx.isCharging && !ctx.isSteered ? steering.aimInput() : input);
        if (!ctx.balance.isDowned && !ctx.isCharging && !ctx.isSteered) steering.turnToLook();
        else ctx.isTurningToLook = false;
        chain.follow(TICK);
        // what the air did not finish of the turn
        if (ctx.settling) {
          const left = turnAirBody(ctx.orientation, ctx.spin, ctx.settling, 0, TICK, ctx.airLimits);
          ctx.up.set(0, 1, 0).applyQuaternion(ctx.orientation);
          ctx.forward.set(0, 0, 1).applyQuaternion(ctx.orientation);
          if (left < SETTLED) ctx.settling = null;
        }
        stepping.feel();
        stepping.step();
        jumping.pushOff();
        // a resting body keeps its pose, so it cannot tip back and forth on its own
        ctx.stillTime = legs.some(({ state }) => state.isSwinging) ? 0 : ctx.stillTime + TICK;
        if (ctx.stillTime < REST_AFTER && !ctx.settling) steering.align();
        watch();
        perception.body.distance = surface.distanceTo(position);
        if (perception.body.distance > definition.stanceHeight * DETACH) {
          ctx.jumpPath = null;
          air.takeToAir();
        } else if (!canHold(ctx.balance, up.y)) air.letGo();
      }
      surface.record(null);
      solve();
      resolve();
      pending -= TICK;
    }
    blendPose(pose, previous, current, pending / TICK);
    takeover?.apply(pose, Math.min(dt, MAX_FRAME));
    if (takeover?.isDone) takeover = null;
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
    const points = new Set([position, ...posed, ...legs.flatMap((leg) => [leg.foothold, leg.swingEnd])]);
    if (ctx.jumpPath) points.add(ctx.jumpPath.from);
    for (const point of ctx.landing?.path.points ?? []) points.add(point);
    points.add(landingSpot);
    if (perception.ahead) points.add(perception.ahead.point);
    if (perception.impact) points.add(perception.impact.point);
    for (const ray of perception.rays) points.add(ray.from).add(ray.to);
    if (chargeToward.lengthSq() > 0) points.add(chargeToward);
    if (ctx.lookAt) points.add(ctx.lookAt);
    for (const point of points) point.add(move);
    chain.shift(x, z);
    resolver?.shift(x, z);
    takeover?.shift(x, z);
  };

  const lookTarget = new Vector3();

  /**
   * The movement goes on from the pose a body lies in: it stands level over that spot, and what is shown steps and
   * rises from that pose to it, see `takeover.ts`.
   */
  const takeOver = (from: CreaturePose): void => {
    const next = createCreatureTakeover(definition, from, surface);
    position.copy(from.bodyNodes[0]!);
    const ground = surface.groundBelow(position, definition.stanceHeight, definition.stanceHeight * DETACH);
    if (ground !== null) position.y = ground + definition.stanceHeight;
    up.set(0, 1, 0);
    ctx.forward.set(0, 0, 1).applyQuaternion(from.bodyOrientations[0]!).setY(0).normalize();
    steering.orient();
    velocity.set(0, 0, 0);
    ctx.control.identity();
    ctx.mode = 'attached';
    ctx.isCharging = false;
    ctx.pending = null;
    ctx.jumpPath = null;
    ctx.landing = null;
    ctx.settling = null;
    ctx.stillTime = 0;
    chain.reset();
    for (const leg of legs) leg.state.isSwinging = false;
    stepping.plant();
    unrest(ctx);
    solve();
    copyPose(previous, current);
    copyPose(pose, current);
    takeover = next;
    takeover.apply(pose, 0);
  };

  return {
    definition,
    takeOver,
    pose,
    get body() {
      return toCreatureLimbBody(definition, pose);
    },
    takeImpact: () => ctx.impact.take(),
    hit: (origin, direction, margin) => hitLegs(definition, pose, origin, direction, margin),
    sever: (leg, segment) => {
      takeover = null;
      return condition.sever(leg, segment);
    },
    heal: () => {
      takeover = null;
      condition.heal();
    },
    perception,
    setDebug: (isOn) => {
      isDebug = isOn;
      if (!isOn) perception.rays.length = 0;
    },
    update,
    shift,
    get mode() {
      return ctx.mode;
    },
    get isDowned() {
      return ctx.balance.isDowned;
    },
    get power() {
      return ctx.power;
    },
    get preparation() {
      return wings?.preparation ?? 0;
    },
    toggleDuck: () => {
      ctx.isDucking = !ctx.isDucking;
    },
    get headroom() {
      return ctx.headroom;
    },
    charge: (toward) => {
      if (ctx.mode !== 'attached' || ctx.balance.isDowned) return;
      // to jump it stands up
      ctx.isDucking = false;
      ctx.isCharging = true;
      if (toward) ctx.chargeToward.copy(toward);
      else ctx.chargeToward.set(0, 0, 0);
    },
    release: jumping.release,
    cancelCharge: jumping.cancelCharge,
    look: (toward) => {
      ctx.lookAt = toward ? lookTarget.copy(toward) : null;
    },
    canJump: (point, normal) =>
      ctx.mode === 'flying' ? flight.planLanding(point, normal) !== null : jumping.planJump(point, normal, ctx.isCharging ? ctx.power : 1) !== null,
    jump: jumping.jump,
    letGo: air.letGo,
  };
}

