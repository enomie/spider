import { MathUtils, Quaternion, Vector3 } from 'three';
import { TICK } from '../../shared/constants';
import { cadenceFor, legNeighbors } from '../gait';
import { liftFoot, planStep, swingFoot } from '../step-planner';
import { DUCK, FLOOR_UP, type CreatureContext } from './context';
import { holdFoot, unrest, type Leg } from './legs';
import { solveLeg } from '../leg-solver';
import type { Probe } from './probe';

/** a standing creature steps until every foot is this close to its foothold */
export const SETTLE_DISTANCE = 0.08;
/** ticks from one look at the feet of a resting creature to the next */
const REST_CHECK_TICKS = 30;
/** seconds without movement or a swinging foot after which the body holds its pose */
export const REST_AFTER = 0.4;
/** fastest a swinging foot moves, on top of twice the body speed */
export const FOOT_SPEED = 16;
/** a planted foot this far from the end of the leg as solved, in leg lengths, is out of its reach */
const MISSED = 0.03;

/** The gait on the ground: which feet swing, and where to. */
export function createStepping(ctx: CreatureContext, prober: Probe) {
  const { gait, movement, scale, pace, senses, surface, velocity, chain, legs, perception } = ctx;
  const { limbOf, probe } = prober;
  /** distance of the outermost foot from the body, for the foot speed while turning */
  const footRadius = Math.max(0, ...legs.map((leg) => Math.hypot(leg.rest.x, leg.rest.z)));
  const isSwinging = (i: number): boolean => legs[i]!.state.isSwinging;

  const target = new Vector3();
  const reached: Vector3[] = [];
  const angles: number[] = [];
  const unturned = new Quaternion();
  /** how far the leg would miss its planted foot with the body as it is now */
  const missOf = ({ chain: limb, anchor: hip, frame, state }: Leg): number => {
    const node = chain.nodes[frame]!;
    target.subVectors(state.foot, node.position).applyQuaternion(unturned.copy(node.orientation).invert());
    // into the space of the node the leg hangs on, as far behind the frame as the mount says
    target.sub(hip).add(limb.mount);
    while (reached.length <= limb.segments.length) reached.push(new Vector3());
    solveLeg(limb, target, angles, reached);
    return reached[limb.segments.length]!.distanceTo(target);
  };

  /** contacts of the standing feet; a foot whose ground is gone lets go */
  const feel = (): void => {
    legs.forEach((leg, i) => {
      const isTouching = !leg.state.isSwinging && leg.isOnGround && senses.isTouching(leg.state.foot);
      perception.feet[i]!.isTouching = isTouching;
      if (!leg.state.isSwinging && leg.isOnGround && !isTouching) unrest(ctx);
      if (!leg.state.isSwinging) leg.isOnGround = isTouching;
    });
  };

  const anchor = new Vector3();

  /** ticks at rest, to space the looks at the feet */
  let restTicks = 0;

  const step = (): void => {
    const footSpeed = velocity.length() + Math.abs(ctx.turnSpeed) * footRadius;
    const isMoving = footSpeed > 1e-3;
    if (isMoving) unrest(ctx);
    // new swings only while moving or while a planted foot is out of place; running swings always finish
    // nothing of a resting creature moves, so its feet are only checked now and then for a world that changed
    const isResting = !isMoving && ctx.stillTime >= REST_AFTER;
    const isDue = !isResting || ++restTicks % REST_CHECK_TICKS === 0;
    const isStepping =
      isMoving ||
      (isDue && !ctx.balance.isDowned && legs.some((leg) => {
        if (leg.state.isSwinging || leg.settleSteps === 0) return false;
        probe(leg);
        return leg.foothold.distanceTo(leg.state.foot) > SETTLE_DISTANCE * scale;
      }));
    // a foot out of place ends the rest
    if (isResting && isStepping) ctx.stillTime = 0;
    // stride and step height grow with the speed above walking pace, not with the key, so they never jump
    const sprinting = MathUtils.clamp(
      (velocity.length() - movement.speed) / Math.max(1e-6, movement.sprintSpeed - movement.speed), 0, 1,
    );
    const maxStride = MathUtils.lerp(gait.maxStride, gait.sprintStride, sprinting) * MathUtils.lerp(1, DUCK.stride, ctx.duck);
    const stepHeight = MathUtils.lerp(gait.stepHeight, gait.sprintStepHeight, sprinting);
    const cadence = cadenceFor({ ...ctx.walking, maxStride }, footSpeed);
    if (isStepping || legs.some(({ state }) => state.isSwinging)) ctx.cycle += cadence * TICK;

    // a stump neither waits nor keeps another waiting
    const neighbors = legNeighbors(legs.map((leg) => leg.state.segmentCount === leg.chain.segments.length));
    const isOnFloor = ctx.up.y > FLOOR_UP && legs.every((leg) => leg.plantedNormal.y > FLOOR_UP);
    for (const [i, leg] of legs.entries()) {
      const { state } = leg;
      const node = chain.nodes[leg.frame]!;
      if (!state.isSwinging) {
        anchor.copy(leg.anchor).applyQuaternion(node.orientation).add(node.position);
        const isLost = !leg.isOnGround;
        const isBeyond = anchor.distanceTo(state.foot) > leg.limb.length;
        // on the floor only
        const isMissed = isMoving && isOnFloor && missOf(leg) > MISSED * leg.limb.length;
        const cycles = planStep(leg, ctx.walking, {
          cycle: ctx.cycle, phase: leg.phase, passed: cadence * TICK,
          isWanted: isStepping && (isMoving || leg.settleSteps > 0),
          isLost: isLost && isStepping, isStretched: isBeyond && isStepping, isMissed: isMissed && isStepping,
        }, neighbors, isSwinging, i);
        if (cycles === null) continue;
        state.isSwinging = true;
        if (!isMoving) leg.settleSteps--;
        liftFoot(leg, cycles / cadence);
        // the lifting foot leaves with the body from where the leg held it a tick ago: the body may have turned past what
        // the leg can still reach
        leg.liftoff.copy(leg.held).sub(leg.rest);
      }
      const isDown = swingFoot(surface, leg, state.foot, (ahead, shift) => limbOf(leg, ahead, shift), {
        dt: TICK, cadence, stance: (1 - ctx.walking.swingFraction) / cadence, stepHeight,
        fastest: FOOT_SPEED * pace + 2 * velocity.length(), settle: SETTLE_DISTANCE * scale,
        isAwaited: false, isClearing: false,
      });
      if (!isDown) continue;
      leg.plantedNormal.copy(leg.footholdNormal);
      leg.isOnGround = leg.hasGround;
      state.isSwinging = false;
    }
    for (const leg of legs) if (!leg.state.isSwinging) holdFoot(chain, leg);
  };

  /** puts every foot on the ground under it */
  const plant = (): void => {
    for (const leg of legs) {
      probe(leg);
      leg.state.foot.copy(leg.foothold);
      leg.plantedNormal.copy(leg.footholdNormal);
      leg.isOnGround = leg.hasGround;
      holdFoot(chain, leg);
    }
  };

  return { feel, step, plant };
}
