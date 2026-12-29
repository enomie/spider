/**
 * Wall climbing: the hips keep close to a high face and go up, down and along it, while hands and feet move from hold to
 * hold, one at a time.
 */
import { MathUtils, Matrix4, Vector3 } from 'three';
import type { Surface } from '../surface';
import { createLimb, createStepper, liftFoot, swingFoot, type Limb } from '../step-planner';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';

const UP = new Vector3(0, 1, 0);
/** left hand, right foot, right hand, left foot: the order they take turns in */
const LIMBS = [
  { isHand: true, sign: 1 }, { isHand: false, sign: -1 }, { isHand: true, sign: -1 }, { isHand: false, sign: 1 },
] as const;

export interface ClimbOptions {
  surface: Surface;
  footwork: ReturnType<typeof createFootwork>;
  /** the hips */
  girdle: Girdle;
  /** of the hips over the ground, standing */
  height: number;
}

export function createClimb({ surface, footwork, girdle, height }: ClimbOptions) {
  const settings = HUMANOID_MOTION.climb;
  const from = new Vector3();
  const to = new Vector3();
  const hit = new Vector3();
  const normal = new Vector3();
  const side = new Vector3();
  const goal = new Vector3();

  let isClimbing = false;
  const length = height * 1.5;
  const holds = LIMBS.map(({ isHand }) => ({
    point: new Vector3(), isMoving: false, stepper: createStepper(),
    limb: createLimb({
      height: settings.reach, sole: isHand ? 0.03 : footwork.feet[0]!.definition.rest.height,
      length, most: 1, least: 0, clearance: 0.1,
    }),
  }));
  const basis = new Matrix4();
  const lead = new Vector3();
  const state = { hands: 0, lean: 0, splay: 0 };

  /** the face ahead of `point`: where it is and the way into it, level */
  const faceAt = (point: Vector3, forward: Vector3): { at: Vector3; into: Vector3 } | null => {
    from.copy(point).addScaledVector(forward, -0.2);
    if (!surface.cast(from, to.copy(point).addScaledVector(forward, settings.reach), hit, normal)) return null;
    if (-normal.dot(forward) < 0.6 || Math.abs(normal.y) > 0.4) return null;
    return { at: hit.clone(), into: normal.clone().setY(0).normalize().negate() };
  };

  /** where limb `i` belongs, `lead` on along the way it moves */
  const spot = (i: number, lead: Vector3, out: Vector3): boolean => {
    const { isHand, sign } = LIMBS[i]!;
    const [across, above] = isHand ? settings.hands : settings.feet;
    side.crossVectors(UP, girdle.forward);
    goal.copy(girdle.point).addScaledVector(side, sign * across).addScaledVector(UP, above).add(lead);
    const face = faceAt(goal, girdle.forward);
    if (!face) return false;
    out.copy(face.at).addScaledVector(face.into, -(isHand ? 0.03 : footwork.feet[0]!.definition.rest.height));
    return true;
  };

  /** the limb of hold `i` as it is now */
  const limbOf = (i: number): Limb => {
    const { limb, point } = holds[i]!;
    limb.joint.copy(girdle.point);
    limb.body.copy(girdle.point);
    limb.up.copy(girdle.forward).negate();
    side.crossVectors(limb.up, UP).normalize();
    limb.frame.setFromRotationMatrix(basis.makeBasis(side, limb.up, goal.crossVectors(side, limb.up)));
    if (!spot(i, lead, limb.place)) limb.place.copy(point);
    limb.home.copy(limb.place);
    return limb;
  };

  const move = (i: number): void => {
    const hold = holds[i]!;
    const { home, frame } = limbOf(i);
    liftFoot(hold.stepper, settings.swingTime);
    hold.stepper.liftoff.subVectors(hold.point, home).applyQuaternion(frame.invert());
    hold.isMoving = true;
  };

  const wanted = new Vector3();
  const wantedSpot = new Vector3();
  return {
    get isClimbing() {
      return isClimbing;
    },
    get state(): Readonly<typeof state> {
      return state;
    },
    /** where the hand on side `sign` (1 left) holds */
    handAt(sign: number, out: Vector3): Vector3 {
      return out.copy(holds[sign > 0 ? 0 : 2]!.point);
    },
    /** whether there is a face ahead of `position` too high to mantle, to hold on to */
    canStart(position: Vector3, forward: Vector3): boolean {
      return [height, HUMANOID_MOTION.mantle.highest + 0.1].every((above) => faceAt(from.copy(position).addScaledVector(UP, above).clone(), forward));
    },
    start(forward: Vector3): void {
      isClimbing = true;
      girdle.forward.copy(forward);
      state.hands = 0;
      footwork.feet.forEach((foot) => (foot.isSwinging = true));
      holds[1]!.point.copy(footwork.feet[1]!.point);
      holds[3]!.point.copy(footwork.feet[0]!.point);
      side.crossVectors(UP, forward);
      for (const i of [0, 2]) holds[i]!.point.copy(girdle.point).addScaledVector(side, LIMBS[i]!.sign * 0.25);
      holds.forEach((_, i) => move(i));
    },
    stop(): void {
      isClimbing = false;
    },
    /**
     * One tick: `up` and `along` (to the left) are the wanted ways, -1..1. Returns true once it has come down to the
     * ground.
     */
    step(dt: number, up: number, along: number): boolean {
      state.hands = Math.min(1, state.hands + dt / settings.reachTime);
      state.lean = settings.lean;
      state.splay = settings.splay;

      // close to the face, square to it
      const face = faceAt(girdle.point, girdle.forward) ?? faceAt(from.copy(girdle.point).addScaledVector(UP, -0.4).clone(), girdle.forward);
      if (face) {
        const near = Math.min(1, 6 * dt);
        girdle.forward.lerp(face.into, near).normalize();
        const off = goal.subVectors(face.at, girdle.point).dot(face.into) - settings.distance;
        girdle.point.addScaledVector(face.into, MathUtils.clamp(off * near, -settings.speed * 2 * dt, settings.speed * 2 * dt));
      }

      side.crossVectors(UP, girdle.forward);
      wanted.copy(side).multiplyScalar(along).addScaledVector(UP, up);
      const isMoving = wanted.lengthSq() > 0.04;
      // it waits for a hand or foot left too far behind, and goes nowhere the face ends
      lead.set(0, 0, 0);
      const isHeld = holds.every((limb, i) =>
        limb.isMoving || !spot(i, lead, wantedSpot) || wantedSpot.sub(limb.point).dot(wanted) < settings.behind);
      if (isMoving && isHeld && state.hands >= 1 && faceAt(from.copy(girdle.point).addScaledVector(wanted, 0.3).clone(), girdle.forward)) {
        girdle.point.addScaledVector(wanted, settings.speed * dt);
      }
      lead.copy(wanted).multiplyScalar(isMoving ? settings.lead : 0);

      // the next hand or foot to move: the one furthest from its place
      if (holds.every((limb) => !limb.isMoving)) {
        let most = isMoving ? settings.lead + 0.05 : 0.12;
        let next = -1;
        holds.forEach((limb, i) => {
          const off = spot(i, lead, wantedSpot) ? limb.point.distanceTo(wantedSpot) : 0;
          if (off > most) [most, next] = [off, i];
        });
        if (next >= 0) move(next);
      }
      holds.forEach((hold, i) => {
        if (!hold.isMoving) return;
        const isDown = swingFoot(surface, hold.stepper, hold.point, () => limbOf(i), {
          dt, cadence: 1 / settings.swingTime, stance: 0, stepHeight: 0.08, fastest: 4, settle: 0.05,
          isAwaited: false, isClearing: false,
        });
        hold.isMoving = !isDown;
      });
      for (const [foot, i] of [[0, 3], [1, 1]] as const) {
        footwork.feet[foot]!.point.copy(holds[i]!.point);
        footwork.feet[foot]!.normal.copy(UP);
        footwork.feet[foot]!.isSwinging = true;
      }

      const ground = surface.groundBelow(girdle.point, 0, height + 0.05);
      return up < -0.2 && ground !== null;
    },
    shift(x: number, z: number): void {
      for (const limb of holds) {
        for (const point of [limb.point, limb.stepper.foothold, limb.stepper.swingEnd]) {
          point.x -= x;
          point.z -= z;
        }
      }
    },
  };
}
