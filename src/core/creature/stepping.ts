import { MathUtils, Quaternion, Vector3 } from 'three';
import { TICK } from '../../shared/constants';
import { cadenceFor, isNeighborSwinging, legNeighbors, swingProgress, takeStep } from '../gait';
import { dampShare } from '../math';
import { FLOOR_UP, type CreatureContext } from './context';
import { solveLeg } from '../leg-solver';
import { holdFoot, unrest, type Leg } from './legs';
import type { Probe } from './probe';

/** a standing creature steps until every foot is this close to its foothold */
const SETTLE_DISTANCE = 0.08;
/** ticks from one look at the feet of a resting creature to the next */
const REST_CHECK_TICKS = 30;
/** seconds without movement or a swinging foot after which the body holds its pose */
export const REST_AFTER = 0.4;
/** share of a swing after which the foot keeps its foothold */
const COMMITTED = 0.5;
/** how fast a swinging foot turns toward a foothold that moved, per second */
const RETARGET_RATE = 30;
/** fastest a swing target moves, on top of twice the body speed */
const RETARGET_SPEED = 16;
/** a planted foot this far from the end of its drawn leg, in leg lengths, is out of its reach */
const MISSED = 0.03;
/** cycles a foot stands before it may be torn off again, so it does not flutter */
const STAND = 0.15;
/** surfaces whose normals agree less than this (cosine) are different ones */
const OTHER_SURFACE = 0.7;
/** how fast the legs of a node coming down leave their jump pose, per second */
const RAISED_RATE = 20;

/** The gait on the ground: which feet swing, and where to. */
export function createStepping(ctx: CreatureContext, prober: Probe) {
  const { definition, gait, movement, scale, pace, senses, velocity, chain, legs, perception } = ctx;
  const { probe, turned, anchor } = prober;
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

  const rest = new Vector3();
  const offset = new Vector3();
  const change = new Vector3();

  /** ticks at rest, to space the looks at the feet */
  let restTicks = 0;
  const held = new Vector3();
  const heldNormal = new Vector3();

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
        probe(leg, 0, rest, 0);
        return leg.foothold.distanceTo(leg.state.foot) > SETTLE_DISTANCE * scale;
      }));
    // a foot out of place ends the rest
    if (isResting && isStepping) ctx.stillTime = 0;
    // stride and step height grow with the speed above walking pace, not with the key, so they never jump
    const sprinting = MathUtils.clamp(
      (velocity.length() - movement.speed) / Math.max(1e-6, movement.sprintSpeed - movement.speed), 0, 1,
    );
    const maxStride = MathUtils.lerp(gait.maxStride, gait.sprintStride, sprinting);
    const stepHeight = MathUtils.lerp(gait.stepHeight, gait.sprintStepHeight, sprinting);
    const cadence = cadenceFor({ ...ctx.walking, maxStride }, footSpeed);
    if (isStepping || legs.some(({ state }) => state.isSwinging)) ctx.cycle += cadence * TICK;

    const neighbors = legNeighbors(legs.map(() => true));
    // the rules for planted feet hold for a whole one walking on an open floor; climbing, obstacles ahead, gathering to
    // jump and limping keep their own ways
    const isRuled = ctx.up.y > FLOOR_UP && !ctx.isCharging && !ctx.perception.ahead && legs.every((leg) => leg.plantedNormal.y > FLOOR_UP && leg.state.segmentCount === leg.chain.segments.length);
    for (const [i, leg] of legs.entries()) {
      const { state } = leg;
      const node = chain.nodes[leg.frame]!;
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
      // off the floor the cycle alone times a swing, which starts only at the beginning of its window
      const phase = swingProgress(ctx.walking, ctx.cycle, leg.phase);
      let starts = false;
      if (!state.isSwinging) {
        leg.swung += cadence * TICK;
        anchor.copy(leg.anchor).applyQuaternion(node.orientation).add(node.position);
        const isLost = !leg.isOnGround;
        const isWanted = isStepping && (isMoving || leg.settleSteps > 0);
        let cycles: number | null = null;
        if (isRuled) {
          const tip = state.points[state.segmentCount]!;
          // the leg as drawn no longer gets to it: that cannot wait for a neighbor
          // turning, the body carries a leg past its joint ranges within a tick: look ahead of the drawn pose
          const isMissed = isMoving && (tip.distanceTo(state.foot) > MISSED * leg.span || (ctx.turnSpeed !== 0 && missOf(leg) > MISSED * leg.span));
          const isTorn = isLost || isMissed || anchor.distanceTo(state.foot) > leg.span;
          const isHeld = !ctx.walking.isOverlapping && isNeighborSwinging(neighbors, isSwinging, i);
          cycles = takeStep(leg.turn, ctx.walking, ctx.cycle, leg.phase, isWanted, isHeld);
          if (cycles === null && isTorn && isStepping && (isLost || (leg.swung - leg.swingCycles > STAND && (isMissed || !isHeld)))) {
            cycles = ctx.walking.swingFraction;
            leg.turn.isWaiting = false;
          }
        } else if (isWanted && phase !== null && phase <= (cadence * TICK) / ctx.walking.swingFraction) {
          cycles = ctx.walking.swingFraction;
        }
        if (cycles === null) {
          // the last resort: one that cannot step now travels with the body rather than be left behind
          if (isLost || anchor.distanceTo(state.foot) > leg.span) {
            leg.isOnGround = false;
            rest.copy(leg.rest).applyQuaternion(node.orientation).add(node.position);
            state.foot.add(change.subVectors(rest, state.foot).clampLength(0, (RETARGET_SPEED * pace + 2 * velocity.length()) * TICK));
          }
          continue;
        }
        starts = true;
        state.isSwinging = true;
        leg.isTimed = isRuled;
        leg.swung = 0;
        leg.swingCycles = cycles;
        if (!isMoving) leg.settleSteps--;
        rest.copy(leg.rest).applyQuaternion(node.orientation).add(node.position);
        // the lifting foot leaves with the body from where the leg held it a tick ago: the body may have turned past what
        // the leg can still reach
        leg.liftoff.copy(leg.held).sub(leg.rest);
      }
      leg.swung += cadence * TICK;
      // a late foot finishes its swing before the cycle counts for it again
      const progress = leg.isTimed
        ? (leg.swung < leg.swingCycles ? leg.swung / leg.swingCycles : null)
        : leg.isLate ? null : phase;

      const t = progress ?? 1;
      const remaining = ((1 - t) * leg.swingCycles) / cadence;
      const stance = (1 - ctx.walking.swingFraction) / cadence;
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
        const share = Math.max(dampShare(RETARGET_RATE, TICK), TICK / (remaining + TICK));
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
    for (const leg of legs) if (!leg.state.isSwinging) holdFoot(chain, leg);
  };

  /** puts every foot on the ground under it */
  const plant = (): void => {
    for (const leg of legs) {
      probe(leg, 0, rest, 0);
      leg.state.foot.copy(leg.foothold);
      leg.plantedNormal.copy(leg.normal);
      leg.isOnGround = leg.hasGround;
      holdFoot(chain, leg);
    }
  };

  return { feel, step, plant };
}
