/**
 * Where the paws go: a planted paw stays where it touched down, is never out of reach of its hip or shoulder and never
 * without a surface under it; a swinging one clears what lies in the way. On the floor the gait times the steps, on a
 * steep surface one paw moves at a time.
 */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from '../surface';
import { createStepTurn, isNeighborSwinging, legNeighbors, takeStep, takeStepInTurn } from '../gait';
import type { GaitDefinition } from '../../shared/creature-definition';
import type { Girdle } from './body-path';
import type { MoverSettings, FootworkSettings } from '../../shared/skeleton/animal-motion';

/** a surface leaning further than this (vertical part of its normal) is climbed */
const STEEP = 0.7;
/** girdles and paws flatter than this (vertical part of the normal) are on an open floor */
const FLOOR_UP = 0.95;
/** a standing paw this far from where it belongs steps there, meters */
const SETTLE = 0.08;
/** share of its full length a leg reaches */
const REACH = 0.96;
/** and the least: closer in, the leg would fold up and whip around */
const FOLDED = 0.4;
/** how far above and below the path height a foothold is looked for */
const ABOVE = 0.15;
const BELOW = 0.45;
/** a planted paw further than this from every surface has lost it, meters */
const LOST = 0.03;
/** how much of a cycle before its turn a paw may take its step early */
const EARLY = 0.35;
/** share of a swing looked ahead for obstacles, and fastest a paw rises over one, meters per second */
const LOOK_AHEAD = 0.25;
/** shares of a swing looked at by one that clears all of it */
const CLEARING = [-0.12, -0.06, 0, 0.06, 0.12, 0.18, 0.25, 0.32];
const RISE = 4;
/** fastest a swinging paw moves on top of twice the body speed, meters per second */
const PAW_SPEED = 9;
/** how far the toe joint stands above the ground it grips from below, as on a ledge it pulls itself onto */
const LEDGE = 0.25;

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
  isSwinging: boolean;
  isGripping: boolean;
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
  isMoving: boolean;
  isSprinting: boolean;
  /** 0..1, how tight the curve is, and how much of its spread the speed calls for */
  curving: number;
  /** seconds a foot stands between two swings, to place it that far ahead; else as suits four legs */
  stance?: number;
  /** look all along the next part of a swing, not at one spot of it, for what a foot has to get over */
  isClearing?: boolean;
  /** walking or turning on an open floor: a paw waits while a neighbor is in the air, if its animal does so */
  isOpenWalk?: boolean;
}

/** how far a girdle is from standing on level ground, 0..1 */
export const steepness = (up: Vector3): number => MathUtils.smoothstep(1 - up.y, 0.2, 1);

/** height of a shoulder or hip from its girdle: climbing, it comes down close to the surface */
export const mountHeight = (mount: Vector3, up: Vector3, height: number, mover: Pick<MoverSettings, 'climbClearance'>): number =>
  MathUtils.lerp(mount.y, mover.climbClearance - height, steepness(up));

export function createFootwork(surface: Surface, definitions: readonly FootDefinition[], height: number, mover: FootworkSettings) {
  const feet = definitions.map((definition) => ({
    definition,
    point: new Vector3(),
    normal: new Vector3(0, 1, 0),
    isSwinging: false,
    isGripping: false,
    from: new Vector3(),
    to: new Vector3(),
    toNormal: new Vector3(0, 1, 0),
    /** share of the swing done, and its seconds */
    progress: 0,
    duration: 0,
    /** how far a swinging paw is raised over what lies in its way */
    over: 0,
    /** its turns to step */
    turn: createStepTurn(),
  }));
  type Leg = (typeof feet)[number];
  // paws are ordered as legs are: front to back, left before right
  const neighbors = legNeighbors(feet.map(() => true));
  const isSwinging = (i: number): boolean => feet[i]!.isSwinging;

  const side = new Vector3();
  const base = new Vector3();
  const end = new Vector3();
  const hit = new Vector3();
  const normal = new Vector3();
  const joint = new Vector3();
  const out = new Vector3();

  const jointOf = ({ definition: { mount } }: Leg, girdle: Girdle, target: Vector3): Vector3 => {
    side.crossVectors(girdle.up, girdle.forward);
    return target.copy(girdle.point).addScaledVector(side, mount.x).addScaledVector(girdle.up, mount.y).addScaledVector(girdle.forward, mount.z);
  };

  /** the surface point nearest to `near`, seen from `eye`, with its normal */
  const closest = (near: Vector3, eye: Vector3, point: Vector3, away: Vector3): boolean => {
    const distance = surface.awayFrom(near, out);
    if (distance === null) return false;
    end.copy(near).addScaledVector(out, -distance);
    // a little past it, so the ray does not stop short
    end.addScaledVector(joint.subVectors(end, eye).normalize(), 0.02);
    return surface.cast(eye, end, point, away);
  };

  /**
   * The toe joint of a paw standing where it belongs with its girdle moved `ahead` meters on; false with nothing in
   * reach of the leg.
   */
  const find = (leg: Leg, girdle: Girdle, ahead: number, curving: number, point: Vector3, away: Vector3): boolean => {
    const { rest, isFront, side: hand, length } = leg.definition;
    const isSteep = girdle.up.y < STEEP;
    const spread = isSteep && isFront ? mover.embrace.width : isSteep ? 0 : (isFront ? mover.turnSpread.front : mover.turnSpread.rear) * curving;
    const reachAhead = isSteep && isFront ? mover.embrace.ahead : 0;
    side.crossVectors(girdle.up, girdle.forward);
    base.copy(girdle.point)
      .addScaledVector(side, rest.x + hand * spread)
      .addScaledVector(girdle.forward, rest.z + ahead + reachAhead);
    const from = joint.copy(base).addScaledVector(girdle.up, ABOVE);
    let isFound = surface.cast(from, end.copy(base).addScaledVector(girdle.up, -height - BELOW), point, away);
    const anchor = jointOf(leg, girdle, new Vector3()).addScaledVector(girdle.forward, ahead);
    if (!isFound || point.distanceTo(anchor) > length) {
      // beside a trunk or beam, or past an edge: around it to whatever is nearest
      base.addScaledVector(girdle.up, -height);
      isFound = closest(base, anchor, point, away);
    }
    if (!isFound) return false;
    point.addScaledVector(away, rest.height);
    const far = point.distanceTo(anchor);
    if (far <= length * REACH && far >= length * FOLDED) return true;
    // too far or right under the joint: the nearest spot of the surface the leg stands on comfortably
    if (far < length * FOLDED) base.copy(anchor).addScaledVector(girdle.up, -length * 0.75);
    else base.copy(point).sub(anchor).setLength(length * 0.85).add(anchor);
    if (!closest(base, anchor, hit, normal)) return false;
    hit.addScaledVector(normal, rest.height);
    const near = hit.distanceTo(anchor);
    if (near > length * REACH || near < length * FOLDED) return false;
    point.copy(hit);
    away.copy(normal);
    return true;
  };

  const isOnSurface = (leg: Leg): boolean => surface.distanceTo(leg.point) < leg.definition.rest.height + LOST;

  const lift = (leg: Leg, duration: number): void => {
    leg.isSwinging = true;
    leg.progress = 0;
    leg.over = 0;
    leg.duration = duration;
    leg.from.copy(leg.point);
  };

  const plant = (leg: Leg): void => {
    leg.isSwinging = false;
    leg.point.copy(leg.to);
    leg.normal.copy(leg.toNormal);
  };

  const under = new Vector3();
  const next = new Vector3();
  const before = new Vector3();
  /** one tick of a swing: an arc to the foothold, over whatever lies on the way */
  const swing = (leg: Leg, girdle: Girdle, stride: Stride, dt: number): void => {
    leg.progress = Math.min(1, leg.progress + dt / leg.duration);
    const left = (1 - leg.progress) * leg.duration;
    const isSteep = girdle.up.y < STEEP;
    // the others take their turns before it lifts again
    const stance = stride.stance ?? leg.duration * (isSteep ? (stride.isSprinting ? 1 : 3) : 0.6);
    const ahead = stride.isMoving ? stride.speed * (left + stance / 2) : 0;
    // late in a swing the paw keeps its foothold. Climbing, the body may be waiting for this very paw: a spot out of
    // reach from where it is now would be torn off at once, and lifted again for ever
    const isReachable = (): boolean =>
      find(leg, girdle, ahead, stride.curving, leg.to, leg.toNormal) &&
      (!isSteep || jointOf(leg, girdle, anchor).distanceTo(leg.to) <= leg.definition.length * REACH);
    if (leg.progress < 0.7 && !isReachable() && !find(leg, girdle, 0, stride.curving, leg.to, leg.toNormal)) {
      jointOf(leg, girdle, leg.to).addScaledVector(girdle.up, -leg.definition.length * 0.7);
      leg.toNormal.copy(girdle.up);
    }
    const radius = leg.definition.rest.height;
    before.copy(leg.point);
    const arc = (progress: number, target: Vector3): Vector3 =>
      target.lerpVectors(leg.from, leg.to, MathUtils.smoothstep(progress, 0, 1))
        .addScaledVector(girdle.up, Math.sin(Math.PI * progress) ** 2 * stride.gait.stepHeight);
    // over an obstacle, not through it: looked for a little ahead, so the paw rises in time
    /** how far the arc has to be raised to pass over what is under it `further` on */
    const over = (further: number): number => {
      const soon = arc(Math.min(1, leg.progress + further), next);
      under.copy(soon).addScaledVector(girdle.up, 0.45);
      return surface.cast(under, soon, hit) ? hit.sub(soon).dot(girdle.up) + radius : 0;
    };
    const needed = stride.isClearing ? Math.max(...CLEARING.map(over)) : over(LOOK_AHEAD);
    leg.over += MathUtils.clamp(needed - leg.over, -RISE * dt, RISE * dt);
    arc(leg.progress, leg.point).addScaledVector(girdle.up, leg.over * Math.min(1, 4 * (1 - leg.progress)));
    const distance = surface.awayFrom(leg.point, out);
    if (distance !== null && distance < radius) leg.point.addScaledVector(out, radius - distance);
    const most = (PAW_SPEED + 2 * stride.speed) * dt;
    leg.point.sub(before).clampLength(0, most).add(before);
    if (leg.progress >= 1 && leg.point.distanceTo(leg.to) <= most) plant(leg);
  };

  const wanted = new Vector3();
  const wantedNormal = new Vector3();
  const anchor = new Vector3();

  const update = (dt: number, front: Girdle, rear: Girdle, stride: Stride): void => {
    const girdleOf = (leg: Leg) => (leg.definition.isFront ? front : rear);
    const isClimbing = front.up.y < STEEP || rear.up.y < STEEP;
    const { time, boundTime, slack } = mover.climb;
    /** how far each paw is from where it belongs */
    const errors = feet.map((leg) => {
      if (leg.isSwinging) return 0;
      return find(leg, girdleOf(leg), 0, stride.curving, wanted, wantedNormal) ? wanted.distanceTo(leg.point) : 0;
    });
    const isRuled = !isClimbing && stride.isOpenWalk === true && mover.isWaitingForNeighbors === true &&
      feet.every((leg) => leg.isSwinging || leg.normal.y > FLOOR_UP);
    feet.forEach((leg, i) => {
      if (leg.isSwinging) return;
      const girdle = girdleOf(leg);
      const isTorn = jointOf(leg, girdle, anchor).distanceTo(leg.point) > leg.definition.length || !isOnSurface(leg);
      const turn = Math.floor(stride.cycle - stride.phases[i]!);
      // climbing, a torn paw waits its turn: the body holds still for it
      const isBusy = isClimbing && feet.some((other) => other.isSwinging && !(stride.isSprinting && other.definition.isFront === leg.definition.isFront));
      // a paw with nothing under it cannot wait
      /** share of the cycle until its own turn comes */
      const until = turn + 1 - (stride.cycle - stride.phases[i]!);
      const isHeld = isRuled && isNeighborSwinging(neighbors, isSwinging, i);
      // a stretched paw over ground waits for its neighbor like any other
      if (isTorn && (!isBusy || !isOnSurface(leg)) && !(isHeld && isOnSurface(leg))) {
        // walking, a leg stretched out just before its turn takes that step early instead of two short ones
        const isEarly = !isClimbing && stride.isMoving && until < EARLY;
        if (isEarly) leg.turn.taken = turn + 1;
        lift(leg, isClimbing ? (stride.isSprinting ? boundTime : time) : isEarly ? (until + stride.gait.swingFraction) / stride.cadence : isRuled ? stride.gait.swingFraction / stride.cadence : 0.12);
      }
      else if (!isClimbing) {
        const isWanted = stride.isMoving || errors[i]! > SETTLE;
        const cycles = isRuled
          ? takeStepInTurn(leg.turn, stride.gait, stride.cycle, stride.phases[i]!, isWanted, neighbors, isSwinging, i).cycles
          : takeStep(leg.turn, stride.gait, stride.cycle, stride.phases[i]!, isWanted, false);
        // a heavy paw that had to wait does not hurry for it: a shorter swing would jerk
        if (cycles !== null) lift(leg, (isRuled ? stride.gait.swingFraction : cycles) / stride.cadence);
      }
    });
    if (isClimbing && feet.every((leg) => !leg.isSwinging)) {
      const groups = stride.isSprinting ? [[0, 1], [2, 3]] : [[0], [1], [2], [3]];
      const need = (group: number[]) => Math.max(...group.map((i) => errors[i]!));
      const next = groups.reduce((a, b) => (need(b) > need(a) ? b : a));
      if (need(next) > slack) for (const i of next) lift(feet[i]!, stride.isSprinting ? boundTime : time);
    }
    for (const leg of feet) {
      if (leg.isSwinging) swing(leg, girdleOf(leg), stride, dt);
      const girdle = girdleOf(leg);
      // around a steep or narrow surface, or up on a ledge it draws itself to
      const rise = anchor.copy(leg.point).sub(girdle.point).dot(girdle.up) + height - leg.definition.rest.height;
      leg.isGripping = !leg.isSwinging && (leg.normal.y < STEEP || rise > LEDGE);
    }
  };

  return {
    feet: feet as readonly Foot[],
    update,
    /** whether a forepaw has hold of a flat top above a steep face, to draw itself up by */
    isHooked(front: Girdle): boolean {
      return front.up.y < STEEP && feet.some((leg) => leg.definition.isFront && !leg.isSwinging && leg.normal.y > 0.9);
    },
    /** how far the body can go on before it would tear a paw off a steep surface; on a floor as far as it likes */
    room(front: Girdle, rear: Girdle, forward: Vector3): number {
      let room = Infinity;
      if (front.up.y >= STEEP && rear.up.y >= STEEP) return room;
      for (const leg of feet) {
        if (leg.isSwinging) continue;
        jointOf(leg, leg.definition.isFront ? front : rear, anchor).sub(leg.point);
        const ahead = anchor.dot(forward);
        const beyond = anchor.lengthSq() - leg.definition.length ** 2;
        // where the line ahead leaves the reach of the leg
        if (beyond > 0) room = ahead > 0 ? 0 : room;
        else room = Math.min(room, Math.sqrt(ahead * ahead - beyond) - ahead);
      }
      return room;
    },
    /** every paw onto its foothold, without a step */
    place(front: Girdle, rear: Girdle): void {
      for (const leg of feet) {
        const girdle = leg.definition.isFront ? front : rear;
        leg.isSwinging = false;
        if (find(leg, girdle, 0, 0, leg.to, leg.toNormal)) plant(leg);
        else jointOf(leg, girdle, leg.point).addScaledVector(girdle.up, -leg.definition.length * 0.7);
      }
    },
    /**
     * In the air, the fore or hind paws: `reach` 0 as they come off the ground, 1 as they stretch for the landing.
     */
    tuck(girdle: Girdle, isFront: boolean, share: number, reach: number): void {
      for (const leg of feet) {
        if (leg.definition.isFront !== isFront) continue;
        const down = isFront ? MathUtils.lerp(0.45, 0.85, reach) : MathUtils.lerp(0.85, 0.55, reach);
        const ahead = isFront ? MathUtils.lerp(0.1, 0.35, reach) : MathUtils.lerp(-0.4, 0.1, reach);
        jointOf(leg, girdle, wanted).addScaledVector(girdle.up, -leg.definition.length * down);
        leg.point.lerp(wanted.addScaledVector(girdle.forward, ahead), share);
        leg.normal.copy(girdle.up);
        leg.isSwinging = true;
        leg.isGripping = false;
        leg.progress = 1;
      }
    },
    /** touching down: one forepaw now, the other `second` seconds on, the hind paws `hind` seconds on */
    land(front: Girdle, rear: Girdle, second: number, hind: number): void {
      for (const [i, leg] of feet.entries()) {
        const { isFront } = leg.definition;
        const girdle = isFront ? front : rear;
        if (i > 0) {
          lift(leg, isFront ? second : hind);
          if (find(leg, girdle, 0, 0, leg.to, leg.toNormal)) continue;
          jointOf(leg, girdle, leg.to).addScaledVector(girdle.up, -leg.definition.length * 0.7);
        } else {
          leg.isSwinging = false;
          if (find(leg, girdle, 0, 0, leg.to, leg.toNormal)) plant(leg);
        }
      }
    },
    shift(x: number, z: number): void {
      for (const { point, from, to } of feet) {
        for (const each of [point, from, to]) {
          each.x -= x;
          each.z -= z;
        }
      }
    },
  };
}
