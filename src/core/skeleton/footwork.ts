/**
 * Where the paws go: a planted paw stays where it touched down, is never out of reach of its hip or shoulder and never
 * without a surface under it; a swinging one clears what lies in the way. When one lifts is the rule of all legs
 * (`step-planner`).
 */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from '../surface';
import { legNeighbors } from '../gait';
import { findFoothold, liftFoot, planStep, swingFoot } from '../step-planner';
import type { GaitDefinition } from '../../shared/creature-definition';
import type { Girdle } from './body-path';
import { createPawFlight } from './paw-flight';
import { createPawPlaces } from './paw-places';
import { createPaws, FLOOR, PAW_SPEED, REACH, SETTLE, STEEP } from './paw';

export { SETTLE };
import type { MoverSettings, FootworkSettings } from '../../shared/skeleton/animal-motion';

/** share of a swing window within which a planned step still starts */
const DUE = 0.5;
/** a turn that begins within this share of a cycle counts as taken by a step just before it */
const SOON = 0.3;
/** a planted paw further than this from every surface has lost it, meters */
const LOST = 0.03;
/** how far the toe joint stands above the ground it grips from below, as on a ledge it pulls itself onto */
const LEDGE = 0.25;
/** room to go on that counts as none, meters */
const NO_ROOM = 0.005;

export interface FootDefinition {
  isFront: boolean;
  /** +1 left, -1 right */
  side: 1 | -1;
  /** toe joint at rest: to the left and ahead of its girdle, and above the surface */
  rest: { x: number; z: number; height: number };
  /** shoulder or hip from its girdle: left, up, ahead */
  mount: Vector3;
  /** of the whole leg */
  length: number;
}

export interface Foot {
  readonly definition: FootDefinition;
  /** toe joint, world */
  readonly point: Vector3;
  /** of the surface it is on or going to */
  readonly normal: Vector3;
  /** where it is to stand next */
  readonly foothold: Vector3;
  isSwinging: boolean;
  isGripping: boolean;
  /** of a swing: whether it keeps time with the gait, 0..1 through it, and its seconds */
  readonly isScheduled: boolean;
  readonly progress: number;
  readonly duration: number;
  /** of a planned swing: where it left the ground */
  readonly from: Vector3;
}

export interface Stride {
  /** gait cycles walked */
  cycle: number;
  /** phase of each foot */
  phases: readonly number[];
  gait: GaitDefinition;
  /** cycles per second */
  cadence: number;
  speed: number;
  /** the way the girdles move, if not the way they face */
  travel?: Vector3;
  isMoving: boolean;
  isSprinting: boolean;
  /** 0..1, how tight the curve is, and how much of its spread the speed calls for */
  curving: number;
  /** seconds a foot stands between two swings, to place it that far ahead */
  stance: number;
  /** look all along the next part of a swing, not at one spot of it, for what a foot has to get over */
  isClearing?: boolean;
  /** how much the hind feet swing as a runner's, 0..1 */
  kick?: number;
  /**
   * The footstep plan: it says where each paw comes down, and with `phases` and the swing fraction when it lifts and
   * lands. The paws only carry it out; a paw lifts out of turn only if it lost its hold or is torn off.
   */
  planned?: (i: number) => Vector3 | null;
  /** a planned foothold further than this share of the leg from the one found there is dropped */
  near?: number;
  /** standing, a paw this far from its place steps there; `SETTLE` without it */
  settle?: number;
  /** a paw lifting just early comes down on the beat */
  keepsBeat?: boolean;
  /** it is meant to go on, whether or not it gets anywhere */
  isDriven?: boolean;
  /** the hind paws: how many times as far ahead they come down, and how high they step */
  hindReach?: number;
  hindStepHeight?: number;
  /** before a leap no paw of these lifts anew, or the forepaws are up in the air */
  hold?: 'front' | 'hind' | 'all' | null;
}

/** how far a girdle is from standing on level ground, 0..1 */
export const steepness = (up: Vector3): number => MathUtils.smoothstep(1 - up.y, 0.2, 1);

/** height of a shoulder or hip from its girdle: climbing, it comes down close to the surface */
export const mountHeight = (mount: Vector3, up: Vector3, height: number, mover: Pick<MoverSettings, 'climbClearance'>): number =>
  MathUtils.lerp(mount.y, mover.climbClearance - height, steepness(up));

export function createFootwork(surface: Surface, definitions: readonly FootDefinition[], standing: number, mover: FootworkSettings) {
  /** how high the body is carried now */
  let height = standing;
  /** how much further out to its side each paw stands, share of how far out it stands */
  let width = 0;
  const feet = createPaws(definitions, standing, mover);
  type Leg = (typeof feet)[number];
  const places = createPawPlaces(surface, feet, mover, () => height, () => width);
  const { jointOf, limbOf } = places;

  /** the foothold of a paw with its girdle moved `moved` meters on; false with nothing in reach of the leg */
  const find = (leg: Leg, girdle: Girdle, moved: number, curving: number): boolean =>
    (leg.hasGround = findFoothold(surface, limbOf(leg, girdle, curving, moved), leg.foothold, leg.footholdNormal));

  const isOnSurface = (leg: Leg): boolean => surface.distanceTo(leg.point) < leg.definition.rest.height + LOST;

  const lift = (leg: Leg, girdle: Girdle, duration: number): void => {
    leg.isSwinging = true;
    liftFoot(leg, duration);
    leg.target = null;
    leg.isScheduled = false;
    const { home, frame } = limbOf(leg, girdle, 0, 0);
    leg.liftoff.subVectors(leg.point, home).applyQuaternion(frame.invert());
  };

  /** aims a swing that has just started at the foothold found */
  const aimAt = (leg: Leg): void => {
    leg.swingEnd.copy(leg.foothold);
    leg.isAimed = true;
  };

  const plant = (leg: Leg): void => {
    leg.isSwinging = false;
    leg.swingEnd.copy(leg.foothold);
    leg.point.copy(leg.foothold);
    leg.normal.copy(leg.footholdNormal);
  };

  const swing = (leg: Leg, girdle: Girdle, stride: Stride, dt: number): void => {
    const speed = stride.isMoving ? stride.speed : 0;
    // where the plan ends, as before a wall, a swing under way looks for its foothold again
    if (!stride.planned) leg.target = null;
    // a change of pace stretches or shortens the swing with the cycle it belongs to
    if (leg.isScheduled && stride.cadence > 0) leg.duration = stride.gait.swingFraction / stride.cadence;
    const isHind = !leg.definition.isFront;
    const isDown = swingFoot(
      surface, leg, leg.point, (later, shift) => limbOf(leg, girdle, stride.curving, speed * later, speed * shift, stride.travel), {
        dt, cadence: stride.cadence, stance: (stride.stance ?? 0) * (isHind ? stride.hindReach ?? 1 : 1),
        stepHeight: (isHind ? stride.hindStepHeight : undefined) ?? stride.gait.stepHeight,
        fastest: PAW_SPEED + 2 * stride.speed, settle: SETTLE, isAwaited: girdle.up.y < STEEP,
        isClearing: !!stride.isClearing, target: leg.target, kick: isHind ? stride.kick : 0,
      },
    );
    if (!isDown) return;
    leg.isSwinging = false;
    leg.normal.copy(leg.footholdNormal);
  };

  const anchor = new Vector3();

  /** a standing paw was out of place at the latest update: the cycle has to run on for it */
  let astray = false;

  /** how far the body can go on before this standing paw would tear off */
  const roomOf = (leg: Leg, girdle: Girdle, forward: Vector3): number => {
    jointOf(leg, girdle, anchor).sub(leg.point);
    const ahead = anchor.dot(forward);
    const beyond = anchor.lengthSq() - leg.definition.length ** 2;
    // where the line ahead leaves the reach of the leg
    if (beyond > 0) return ahead > 0 ? 0 : Infinity;
    return Math.sqrt(ahead * ahead - beyond) - ahead;
  };

  /** whether someone else moves this paw */
  const isHeldBy = (leg: Leg, { hold }: Stride): boolean => hold === 'all' || hold === (leg.definition.isFront ? 'front' : 'hind');

  const update = (dt: number, front: Girdle, rear: Girdle, stride: Stride): void => {
    const girdleOf = (leg: Leg) => (leg.definition.isFront ? front : rear);
    const isClimbing = front.up.y < STEEP || rear.up.y < STEEP;
    const { time, boundTime } = mover.climb;
    const neighbors = legNeighbors(feet.map(() => true));
    // a paw someone else holds is none the others have to wait for
    const isInAir = (i: number): boolean => feet[i]!.isSwinging && !isHeldBy(feet[i]!, stride);
    astray = false;
    feet.forEach((leg, i) => {
      if (leg.isSwinging) return;
      const girdle = girdleOf(leg);
      const isHeld = isHeldBy(leg, stride);
      if (isHeld) return;
      if (stride.planned) {
        const since = MathUtils.euclideanModulo(stride.cycle - stride.phases[i]!, 1);
        const turn = Math.floor(stride.cycle - stride.phases[i]!);
        const isDue = since < stride.gait.swingFraction * DUE && turn !== leg.turn.taken;
        // running, a leg trails stretched as it pushes off into the flight
        const isOff = !isOnSurface(leg) || jointOf(leg, girdle, anchor).distanceTo(leg.point) > leg.definition.length * (stride.gait.swingFraction > 0.5 ? 1 : REACH);
        if (!isDue && !isOff) return;
        // coming just before its turn, a step out of turn stands for that one: else it would set down and lift right again
        leg.turn.taken = !isDue && since > 1 - SOON ? turn + 1 : turn;
        leg.turn.isWaiting = false;
        // to come down when the plan says
        const left = Math.max(stride.gait.swingFraction - since, stride.gait.swingFraction / 2);
        find(leg, girdle, 0, stride.curving);
        lift(leg, girdle, (isDue ? left : stride.gait.swingFraction) / stride.cadence);
        // out of turn it is a step to catch itself: the plan's foothold belongs to a later landing
        leg.target = isDue ? stride.planned(i) : null;
        // on sprawled legs, one they would reach only by twisting past their joints is left to the search
        if (leg.target && stride.near !== undefined) {
          const found = find(leg, girdle, stride.speed * left / stride.cadence, stride.curving);
          if (!found || leg.target.distanceTo(leg.foothold) > leg.definition.length * stride.near) leg.target = null;
        }
        leg.isScheduled = isDue;
        leg.from.copy(leg.point);
        return;
      }
      const error = find(leg, girdle, 0, stride.curving) ? leg.foothold.distanceTo(leg.point) : 0;
      const settle = stride.settle ?? SETTLE;
      astray ||= error > settle;
      const cycles = planStep(leg, stride.gait, {
        cycle: stride.cycle, phase: stride.phases[i]!, passed: stride.cadence * dt,
        isWanted: stride.isMoving || error > settle,
        isLost: !isOnSurface(leg),
        keepsBeat: stride.keepsBeat,
        isStretched: jointOf(leg, girdle, anchor).distanceTo(leg.point) > leg.definition.length,
        // on the floor, one past what the leg reaches lifts at once; so does one that holds the body back with nothing
        // to step to from where the body is, or both would wait for each other
        isMissed: (stride.isMoving && !stride.isSprinting && Math.min(front.up.y, rear.up.y) > FLOOR && anchor.distanceTo(leg.point) > leg.definition.length * REACH) ||
          (!!stride.isDriven && !leg.hasGround && isClimbing && roomOf(leg, girdle, front.forward) < NO_ROOM),
      }, neighbors, isInAir, i);
      if (cycles !== null) lift(leg, girdle, isClimbing ? (stride.isSprinting ? boundTime : time) : cycles / stride.cadence);
    });
    for (const leg of feet) {
      // a held paw is moved by whoever holds it
      const isHeld = isHeldBy(leg, stride);
      if (leg.isSwinging && !isHeld) swing(leg, girdleOf(leg), stride, dt);
      const girdle = girdleOf(leg);
      // around a steep or narrow surface, or up on a ledge it draws itself to
      const rise = anchor.copy(leg.point).sub(girdle.point).dot(girdle.up) + height - leg.definition.rest.height;
      leg.isGripping = !leg.isSwinging && (leg.normal.y < STEEP || rise > LEDGE);
      // what it moves at, to go on from as it takes to the air; whoever holds a swinging one keeps count of its own
      if (isHeld && leg.isSwinging) continue;
      if (dt > 0) leg.velocity.subVectors(leg.point, leg.last).divideScalar(dt).clampLength(0, PAW_SPEED + 2 * stride.speed);
      leg.last.copy(leg.point);
    }
  };

  return {
    feet: feet as readonly Foot[],
    update,
    setWidth(value: number): void {
      width = value;
    },
    /** on two legs, side by side: going aside each foot steps out as far as the other */
    setAbreast: places.setAbreast,
    /** how far the hind legs hang from where the girdle has them */
    setHipShift: places.setHipShift,
    setHeight(value: number): void {
      height = value;
    },
    isAstray: (): boolean => astray,
    /** whether a forepaw has hold of a flat top above a steep face, to draw itself up by */
    isHooked(front: Girdle): boolean {
      return front.up.y < STEEP && feet.some((leg) => leg.definition.isFront && !leg.isSwinging && leg.normal.y > 0.9);
    },
    /** how far the body can go on before it would tear a paw off a steep surface; on a floor as far as it likes */
    room(front: Girdle, rear: Girdle, forward: Vector3): number {
      let room = Infinity;
      if (front.up.y >= STEEP && rear.up.y >= STEEP) return room;
      for (const leg of feet) {
        if (!leg.isSwinging) room = Math.min(room, roomOf(leg, leg.definition.isFront ? front : rear, forward));
      }
      return room;
    },
    /**
     * Coming down: the paws in `down` take hold below where they are, the others swing on to their footholds in
     * `seconds`, from where they are.
     */
    touchDown(front: Girdle, rear: Girdle, down: readonly number[], seconds: number, cycle: number, phases: readonly number[]): void {
      for (const [i, leg] of feet.entries()) {
        const girdle = leg.definition.isFront ? front : rear;
        const ahead = anchor.copy(leg.point).sub(girdle.point).dot(girdle.forward) - leg.definition.rest.z;
        const isFound = find(leg, girdle, down.includes(i) ? ahead : 0, 0);
        // only a paw that is there takes hold; any other gets there by its own swing
        if (down.includes(i) && isFound && leg.foothold.distanceTo(leg.point) <= SETTLE) {
          leg.isSwinging = false;
          leg.normal.copy(leg.footholdNormal);
          continue;
        }
        lift(leg, girdle, seconds);
        leg.turn.taken = Math.floor(cycle - phases[i]!);
        aimAt(leg);
      }
    },
    /** every paw onto its foothold without a step: only for a body that is put somewhere (spawn) */
    place(front: Girdle, rear: Girdle): void {
      for (const leg of feet) {
        const girdle = leg.definition.isFront ? front : rear;
        find(leg, girdle, 0, 0);
        plant(leg);
      }
    },
    ...createPawFlight(surface, feet, places),
    /** how far each paw is above the surface */
    gaps: (): number[] => feet.map((leg) => surface.distanceTo(leg.point) - leg.definition.rest.height),
    shift(x: number, z: number): void {
      for (const { point, foothold, swingEnd, from } of feet) {
        for (const each of [point, foothold, swingEnd, from]) {
          each.x -= x;
          each.z -= z;
        }
      }
    },
  };
}
