import { Quaternion, Vector3 } from 'three';
import { nodeThicknesses } from '../../shared/creature-definition';
import { TICK } from '../../shared/constants';
import { computeAppendagePoints } from '../appendage';
import { createBodyClearance } from '../body-clearance';
import { createGaze } from '../gaze';
import { solveLeg } from '../leg-solver';
import { dampShare, RADIANS } from '../math';
import { createBreathing } from './breathing';
import { CROUCH_DEPTH, DUCK, forwardAxis, leftAxis, type CreatureContext } from './context';
import { twitchStump } from './stump-twitch';
import type { CreaturePose } from './types';

/** how far the nose lifts at full charge, radians */
const CROUCH_LEAN = 0.22;
/** how far the rear moves while pumping, share of its length */
const PUMP = 0.16;
/** how fast the body sags or straightens up, per second */
const SAG_RATE = 4;
/** how far an eye stalk leans toward what it looks at, radians */
const STALK_LEAN = 0.4;
/** something closer than this to the lead body node, in its widths, is threatened */
const THREAT_NEAR = 2.5;
/** how fast the threat posture comes and goes, per second */
const THREAT_RATE = 6;

/** Writes the drawn pose from the simulated one: sag, crouch, breath, legs, wings and appendages. */
export function createPresentation(ctx: CreatureContext, current: CreaturePose) {
  const { definition, scale, surface, position, orientation, chain, legs, appendages, wings, absorber } = ctx;
  const wingList = wings?.wings ?? [];
  const caseList = wings?.cases ?? [];
  const clearance = createBodyClearance(definition.body, surface, scale);
  const breathe = createBreathing(ctx, current);
  const stalkGaze = createGaze();

  const target = new Vector3();
  const inverse = new Quaternion();
  const lean = new Quaternion();
  const rolled = new Quaternion();
  const turn = new Quaternion();
  const axis = new Vector3();
  const seen = new Vector3();
  const absorbed = new Vector3();
  /** the sag as shown, on its way to the balance */
  const sag = { roll: 0, pitch: 0, drop: 0 };
  /** 0..1, how far the threat posture is taken */
  let threat = 0;

  const updateThreat = (): void => {
    const isThreatened =
      ctx.lookAt !== null &&
      ctx.mode === 'attached' &&
      !ctx.isSteered &&
      ctx.lookAt.distanceTo(position) < definition.body[0]!.size[0] * THREAT_NEAR;
    threat += ((isThreatened ? 1 : 0) - threat) * Math.min(1, THREAT_RATE * TICK);
  };

  /** on its way to what the balance asks of it; a creature that holds nothing does not sag */
  const updateSag = (share: number): void => {
    const isHeld = ctx.mode === 'attached';
    // lying, the belly of the lead node rests on the ground
    const lying = Math.max(0, 1 - definition.body[0]!.size[1] / 2 / definition.stanceHeight);
    const drop = ctx.balance.isDowned ? Math.max(lying, ctx.balance.drop) : ctx.balance.drop;
    sag.roll += ((isHeld ? ctx.balance.roll : 0) - sag.roll) * share;
    sag.pitch += ((isHeld ? ctx.balance.pitch : 0) - sag.pitch) * share;
    sag.drop += ((isHeld ? drop : 0) - sag.drop) * share;
  };

  /** body nodes from the simulated chain: leaning, crouched, sagging and dipping */
  const poseBody = (crouch: number): void => {
    const dip = definition.stanceHeight * (CROUCH_DEPTH * crouch + DUCK.depth * ctx.duck);
    absorber.offset(absorbed);
    lean.setFromAxisAngle(leftAxis, sag.pitch - CROUCH_LEAN * crouch).multiply(rolled.setFromAxisAngle(forwardAxis, sag.roll));
    current.orientation.copy(orientation).multiply(lean);
    chain.nodes.forEach((node, i) => {
      const shown = current.bodyOrientations[i]!.copy(node.orientation);
      if (chain.isRigid[i]) {
        shown.multiply(lean);
        const { rise = 0, slope = 0 } = definition.body[i]!;
        current.bodyNodes[i]!.set(0, rise, -chain.offsets[i]!).applyQuaternion(shown).add(position);
        // a negative turn about the left axis lifts the front
        if (slope) shown.multiply(rolled.setFromAxisAngle(leftAxis, -slope * RADIANS));
      } else {
        current.bodyNodes[i]!.copy(node.position);
      }
      current.bodyNodes[i]!.addScaledVector(node.up, -dip - sag.drop * definition.stanceHeight).add(absorbed);
    });
  };

  const updateStalkGaze = (): void => {
    const isLooking = ctx.lookAt !== null && ctx.mode === 'attached';
    if (isLooking) {
      seen.subVectors(ctx.lookAt!, current.bodyNodes[0]!).applyQuaternion(inverse.copy(current.bodyOrientations[0]!).invert());
    }
    stalkGaze.update(isLooking ? seen : null, TICK);
  };

  const keepClear = (): void =>
    clearance.solve(
      current.bodyNodes.map((point, i) => ({ position: point, orientation: current.bodyOrientations[i]! })),
      chain.nodes[0]!.up,
      TICK,
    );

  /** each leg from its body node to its foot */
  const poseLegs = (): void => {
    for (const leg of legs) {
      const node = current.bodyNodes[leg.state.bodyNode]!;
      const shown = current.bodyOrientations[leg.state.bodyNode]!;
      target.subVectors(leg.state.foot, node).applyQuaternion(inverse.copy(shown).invert());
      solveLeg(leg.chain, target, leg.angles, leg.state.points);
      if (leg.state.segmentCount < leg.chain.segments.length) twitchStump(leg, ctx.age);
      for (const point of leg.state.points) point.applyQuaternion(shown).add(node);
    }
  };

  /** pumping up for flight, the rear goes in and out */
  const pumpRear = (): void => {
    if (!wings?.pumping) return;
    const last = definition.body.length - 1;
    const reach = definition.body[last]!.size[2] * PUMP * wings.pumping;
    current.bodyNodes[last]!.add(seen.set(0, 0, -reach).applyQuaternion(current.bodyOrientations[last]!));
  };

  const poseWings = (): void => {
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
  };

  /** tips an eye stalk, in body space, from its mount toward the gaze */
  const leanStalk = (points: Vector3[]): void => {
    if (!ctx.lookAt || ctx.mode !== 'attached') return;
    // tipping about this axis moves the upper end toward the yaw of the gaze
    turn.setFromAxisAngle(axis.set(Math.cos(stalkGaze.yaw), 0, -Math.sin(stalkGaze.yaw)), STALK_LEAN);
    for (const point of points.slice(1)) point.sub(points[0]!).applyQuaternion(turn).add(points[0]!);
  };

  const poseAppendages = (crouch: number): void => {
    appendages.forEach((appendage, i) => {
      const { bodyNode, tip } = appendage.definition;
      const { points } = current.appendages[i]!;
      computeAppendagePoints(appendage, ctx.age, ctx.cycle, crouch, threat, points);
      if (tip === 'eye') leanStalk(points);
      for (const point of points) point.applyQuaternion(current.bodyOrientations[bodyNode]!).add(current.bodyNodes[bodyNode]!);
      clearance.solveChain(points, nodeThicknesses(appendage.definition), chain.nodes[0]!.up);
    });
  };

  const solve = (): void => {
    updateThreat();
    // ease in, so the body sinks quickly and then tenses the last bit
    const crouch = ctx.charge.isHeld ? 1 - (1 - ctx.charge.power) ** 2 : 0;
    const share = dampShare(SAG_RATE, TICK);
    updateSag(share);
    poseBody(crouch);
    updateStalkGaze();
    keepClear();
    breathe(share);
    poseLegs();
    wings?.update(TICK, ctx.mode === 'flying' || (ctx.mode === 'attached' && ctx.charge.isHeld && ctx.charge.power >= 1), ctx.mode === 'flying' && !ctx.landing && ctx.isGliding);
    pumpRear();
    poseWings();
    poseAppendages(crouch);
  };

  return { solve };
}
