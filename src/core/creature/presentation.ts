import { MathUtils, Quaternion, Vector3 } from 'three';
import { nodeThicknesses } from '../../shared/creature-definition';
import { TICK } from '../../shared/constants';
import { computeAppendagePoints } from '../appendage';
import { createBodyClearance } from '../body-clearance';
import { createGaze } from '../gaze';
import { solveLeg } from '../leg-solver';
import { computeIdleWave } from '../idle-wave';
import { dampShare } from '../math';
import { CROUCH_DEPTH, forwardAxis, leftAxis, type CreatureContext } from './context';
import type { Leg } from './legs';
import type { CreaturePose } from './types';

/** how far the nose lifts at full charge, radians */
const CROUCH_LEAN = 0.22;
/** how far the rear moves while pumping, share of its length */
const PUMP = 0.16;
/** one breath of one that stands: seconds, and how far what breathes rises and falls as a share of its height */
const BREATH = { period: 2.6, depth: 0.025 };
/** slower than this it stands */
const STILL = 1e-3;
/** how fast the body sags or straightens up, per second */
const SAG_RATE = 4;
/** how far an eye stalk leans toward what it looks at, radians */
const STALK_LEAN = 0.4;
/** something closer than this to the lead body node, in its widths, is threatened */
const THREAT_NEAR = 2.5;
/** how fast the threat posture comes and goes, per second */
const THREAT_RATE = 6;
/** twitching of a stump: radians at rest and added by a fresh cut, how fast the cut calms down, and beats per second */
const TWITCH = { rest: 0.05, fresh: 0.45, calm: 1.2, rate: 7 };

/** Writes the drawn pose from the simulated one: sag, crouch, legs, wings and appendages. */
export function createPresentation(ctx: CreatureContext, current: CreaturePose) {
  const { definition, scale, surface, position, orientation, chain, legs, appendages, wings, absorber } = ctx;
  const wingList = wings?.wings ?? [];
  const caseList = wings?.cases ?? [];
  const clearance = createBodyClearance(definition.body, surface, scale);

  const target = new Vector3();
  const inverse = new Quaternion();
  const lean = new Quaternion();
  const rolled = new Quaternion();

  const stalkGaze = createGaze();

  const turn = new Quaternion();
  const axis = new Vector3();
  const seen = new Vector3();
  const absorbed = new Vector3();
  /** the sag as shown, on its way to the balance */
  const sag = { roll: 0, pitch: 0, drop: 0 };

  const gazeToward = (): void => {
    const isLooking = ctx.lookAt !== null && ctx.mode === 'attached';
    if (isLooking) {
      seen.subVectors(ctx.lookAt!, current.bodyNodes[0]!).applyQuaternion(inverse.copy(current.bodyOrientations[0]!).invert());
    }
    stalkGaze.update(isLooking ? seen : null, TICK);
  };

  /** tips an eye stalk, in body space, from its mount toward the gaze */
  const leanStalk = (points: Vector3[]): void => {
    if (!ctx.lookAt || ctx.mode !== 'attached') return;
    // tipping about this axis moves the upper end toward the yaw of the gaze
    turn.setFromAxisAngle(axis.set(Math.cos(stalkGaze.yaw), 0, -Math.sin(stalkGaze.yaw)), STALK_LEAN);
    for (const point of points.slice(1)) point.sub(points[0]!).applyQuaternion(turn).add(points[0]!);
  };

  /** a stump goes through the motions of the whole leg and jerks up and down on top, wildly right after the cut */
  const twitch = ({ chain: { side, heading, mount }, cutAt, state: { points } }: Leg): void => {
    const theta = side * MathUtils.degToRad(heading);
    const amount = TWITCH.rest + TWITCH.fresh * Math.exp(-(ctx.age - cutAt) * TWITCH.calm);
    const beat = Math.sin(2 * Math.PI * TWITCH.rate * ctx.age + theta * 5) * Math.sin(ctx.age * 3.1 + theta * 2);
    turn.setFromAxisAngle(axis.set(Math.cos(theta), 0, -Math.sin(theta)), amount * beat);
    for (const point of points.slice(1)) point.sub(mount).applyQuaternion(turn).add(mount);
  };

  /** 0..1, how much of the breathing shows */
  let breathing = 0;
  /** 0..1, how far the threat posture is taken */
  let threat = 0;

  const solve = (): void => {
    const isThreatened =
      ctx.lookAt !== null &&
      ctx.mode === 'attached' &&
      !ctx.isSteered &&
      ctx.lookAt.distanceTo(position) < definition.body[0]!.size[0] * THREAT_NEAR;
    threat += ((isThreatened ? 1 : 0) - threat) * Math.min(1, THREAT_RATE * TICK);
    // ease in, so the body sinks quickly and then tenses the last bit
    const crouch = ctx.isCharging ? 1 - (1 - ctx.power) ** 2 : 0;
    const dip = definition.stanceHeight * CROUCH_DEPTH * crouch;
    absorber.offset(absorbed);
    const share = dampShare(SAG_RATE, TICK);
    const isHeld = ctx.mode === 'attached';
    // lying, the belly of the lead node rests on the ground
    const lying = Math.max(0, 1 - definition.body[0]!.size[1] / 2 / definition.stanceHeight);
    sag.roll += ((isHeld ? ctx.balance.roll : 0) - sag.roll) * share;
    sag.pitch += ((isHeld ? ctx.balance.pitch : 0) - sag.pitch) * share;
    sag.drop += ((isHeld ? (ctx.balance.isDowned ? Math.max(lying, ctx.balance.drop) : ctx.balance.drop) : 0) - sag.drop) * share;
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
    // standing it breathes: with its rear where no leg hangs on it, else as a whole on its planted legs
    const last = definition.body.length - 1;
    const isStill = ctx.mode === 'attached' && !ctx.isCharging && ctx.velocity.length() < STILL;
    breathing += ((isStill ? 1 : 0) - breathing) * share;
    const isRearFree = last > 0 && !legs.some((leg) => leg.state.bodyNode === last);
    const rise = computeIdleWave(ctx.age, BREATH.period) * definition.body[last]!.size[1] * BREATH.depth * breathing;
    current.bodyNodes.forEach((node, i) => {
      if (!isRearFree || i === last) node.addScaledVector(chain.nodes[i]!.up, rise);
    });
    for (const leg of legs) {
      const node = current.bodyNodes[leg.state.bodyNode]!;
      const shown = current.bodyOrientations[leg.state.bodyNode]!;
      target.subVectors(leg.state.foot, node).applyQuaternion(inverse.copy(shown).invert());
      solveLeg(leg.chain, target, leg.angles, leg.state.points);
      if (leg.state.segmentCount < leg.chain.segments.length) twitch(leg);
      for (const point of leg.state.points) point.applyQuaternion(shown).add(node);
    }
    wings?.update(TICK, ctx.mode === 'flying' || (ctx.mode === 'attached' && ctx.isCharging && ctx.power >= 1), ctx.mode === 'flying' && !ctx.landing && ctx.isGliding);
    // pumping, the rear goes in and out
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
      computeAppendagePoints(appendage, ctx.age, ctx.cycle, crouch, threat, points);
      if (appendage.definition.tip === 'eye') leanStalk(points);
      for (const point of points) point.applyQuaternion(current.bodyOrientations[index]!).add(current.bodyNodes[index]!);
      clearance.solveChain(
        points,
        nodeThicknesses(appendage.definition),
        chain.nodes[0]!.up,
      );
    });
  };

  return { solve };
}
