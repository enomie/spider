/** Standing and walking: moves the body, places the paws and poses the legs to them. */
import { Euler, Quaternion, Vector3 } from 'three';
import { cadenceFor } from '../../core/gait';
import { TIGER_GAITS, TIGER_RUN } from '../shared/tiger-gaits';
import { TIGER_WALK } from '../shared/tiger-walk';
import { groupOf, type SkeletonDefinition } from '../shared/skeleton-definition';
import { TIGER_BACK } from '../shared/tiger-back';
import { computeBackMotion, computeCurve, computeRunMotion, computeTail } from './back';
import { TIGER_JUMP } from '../shared/tiger-jump';
import { planJump, updateJump, type Jump, type Jumper, type Sight } from './jumping';
import { TIGER_CLIMB } from '../shared/tiger-climb';
import { clingOrientation, clingPosition, findTrunk, holdOf, updateClimb, type Climb, type Trunk } from './climbing';
import { findLegChain, solveLegAngles, type LegChain } from './leg-ik';
import { computePose, levelPitch, measureGroundOffset, type JointAngles, type Segment, type SegmentPose } from './skeleton';

const RADIANS = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const LATERAL = new Vector3(1, 0, 0);
/** how fast height and pitch follow the ground, per second */
const SETTLE_RATE = 8;
const AIM_PASSES = 3;
const FORWARD = new Vector3(0, 0, 1);

function add(a: JointAngles[string], b: NonNullable<JointAngles[string]>): NonNullable<JointAngles[string]> {
  const sum = { ...a };
  for (const key of ['bend', 'twist', 'side', 'slide'] as const) {
    if (b[key] !== undefined) sum[key] = (sum[key] ?? 0) + b[key];
  }
  return sum;
}
/** part of the allowed lag over which the body slows down */
const EASE = 0.3;
/** share of the back's rounding the hips take up, so the shoulders do not sink with it */
const HIP_SHARE = 0.9;

/** height of the ground below a point, looking down from `from`; null where there is none */
export type GroundProbe = (x: number, z: number, from: number) => number | null;

export interface Paw {
  name: keyof typeof TIGER_WALK.phases;
  chain: LegChain;
  isFront: boolean;
  /** toe joint at rest, in body space: left, forward */
  rest: { x: number; z: number; height: number };
  /** where the toe joint is, world */
  point: Vector3;
  from: Vector3;
  to: Vector3;
  isSwinging: boolean;
  /** 0..1 while swinging */
  progress: number;
  /** where the paw lifted, in body space, meters left and forward */
  lifted: { x: number; z: number };
  /** where the cycle stood at its phase when last looked */
  local: number;
}

/** open air: nothing in the way of a jump */
const OPEN: Sight = { cast: () => false, distanceTo: () => Infinity };

/** where to go, and which way the viewer looks: forward and back are up and down a trunk */
export interface MoveInput {
  x: number;
  z: number;
  isSprinting?: boolean;
  facing?: { x: number; z: number };
}

export function createLocomotion(
  definition: SkeletonDefinition,
  segments: readonly Segment[],
  probe: GroundProbe,
  start = new Vector3(),
  sight: Sight = OPEN,
) {
  const { gait } = TIGER_WALK;
  // the rest pose on level ground, root above the origin: all offsets are taken from it
  const pitch = levelPitch(segments);
  const restPose = computePose(segments, {}, new Vector3(0, definition.rootHeight, 0), new Quaternion().setFromAxisAngle(LATERAL, pitch));
  const rootHeight = definition.rootHeight + measureGroundOffset(segments, restPose, () => 0);
  const lift = rootHeight - definition.rootHeight;

  const paws: Paw[] = (['hindRight', 'frontRight', 'hindLeft', 'frontLeft'] as const).map((name) => {
    const isFront = name.startsWith('front');
    const chain = findLegChain(segments, name.endsWith('Left') ? 'Left' : 'Right', isFront);
    const toe = restPose[chain.toes]!.start;
    return {
      name, chain, isFront,
      rest: { x: toe.x, z: toe.z, height: toe.y + lift },
      point: new Vector3(), from: new Vector3(), to: new Vector3(),
      isSwinging: false, progress: 0, lifted: { x: 0, z: 0 }, local: 0,
    };
  });
  const average = (isFront: boolean) => paws.filter((p) => p.isFront === isFront).reduce((sum, p) => sum + p.rest.z, 0) / 2;
  const [frontZ, hindZ] = [average(true), average(false)];

  const position = new Vector3(start.x, 0, start.z);
  let heading = 0;
  let speed = 0;
  let cycle = 0;
  let height = 0;
  let slope = 0;
  /** 0 standing, 1 walking, eased */
  let stir = 0;
  /** 0 walk, 1 trot, 2 gallop, and between */
  let blend = 0;
  let runSpeed: number = TIGER_RUN.speed;
  /** degrees per second, eased */
  let turning = 0;
  /** how much the back moves: 0 stiff, 1 as meant */
  let backMotion = 1;
  const orientation = new Quaternion();
  /** the tail as counterweight, eased: degrees per segment */
  let tail = { swing: 0, lift: 0 };
  let lastSpeed = 0;
  const balance = (dt: number, swing: number, lift: number) => {
    const { most, ease } = TIGER_BACK.counter;
    const share = 1 - Math.exp(-ease * dt);
    const clamp = (value: number) => Math.min(most, Math.max(-most, value));
    tail = { swing: tail.swing + (clamp(swing) - tail.swing) * share, lift: tail.lift + (clamp(lift) - tail.lift) * share };
  };

  const toWorld = (x: number, z: number, at = position, turn = heading) =>
    new Vector3(x, 0, z).applyAxisAngle(UP, turn).add(new Vector3(at.x, 0, at.z));
  const middle = (frontZ + hindZ) / 2;
  /** where a paw rests under a body curved by the turn: fore and hind quarters swung about the middle */
  const restOf = (paw: Paw) => {
    const angle = computeCurve(turning * backMotion).bend * RADIANS * (paw.isFront ? 1 : -1);
    const ahead = paw.rest.z - middle;
    return {
      x: paw.rest.x * Math.cos(angle) + ahead * Math.sin(angle),
      z: middle + ahead * Math.cos(angle) - paw.rest.x * Math.sin(angle),
    };
  };
  /** ground under a point, `fallback` where the probe finds none */
  const groundUnder = (point: Vector3, fallback: number) => probe(point.x, point.z, fallback + definition.rootHeight) ?? fallback;
  /** into body space, level */
  const toBody = (point: Vector3) => {
    const [x, z] = [point.x - position.x, point.z - position.z];
    return { x: x * Math.cos(heading) - z * Math.sin(heading), z: x * Math.sin(heading) + z * Math.cos(heading) };
  };
  /** a value of the gaits, blended */
  const mix = (of: (index: number) => number) => {
    const low = Math.min(1, Math.floor(blend));
    return of(low) + (of(low + 1) - of(low)) * (blend - low);
  };
  const ramp = (value: number, [from, to]: readonly [number, number]) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  /** the foothold of a paw for a body standing at `at`, facing `turn` */
  const findFoothold = (paw: Paw, at: Vector3, turn: number): Vector3 => {
    const rest = restOf(paw);
    const point = toWorld(rest.x, rest.z, at, turn);
    point.y = groundUnder(point, paw.point.y - paw.rest.height) + paw.rest.height;
    return point;
  };

  /** height and pitch of the body over the ground under its paws */
  const carry = (dt: number) => {
    const level = (isFront: boolean) =>
      paws.filter((p) => p.isFront === isFront).reduce((sum, p) => {
        const ground = p.isSwinging ? p.from.y + (p.to.y - p.from.y) * p.progress : p.point.y;
        return sum + ground - p.rest.height;
      }, 0) / 2;
    const [front, hind] = [level(true), level(false)];
    const nextSlope = Math.atan2(front - hind, frontZ - hindZ);
    const nextHeight = hind - ((front - hind) / (frontZ - hindZ)) * hindZ + rootHeight - TIGER_WALK.crouch;
    const share = dt > 0 ? 1 - Math.exp(-SETTLE_RATE * dt) : 1;
    height += (nextHeight - height) * share;
    slope += (nextSlope - slope) * share;
    position.y = height;
    orientation.setFromAxisAngle(UP, heading).multiply(new Quaternion().setFromAxisAngle(LATERAL, pitch - slope));
  };

  for (const paw of paws) {
    paw.point.copy(toWorld(paw.rest.x, paw.rest.z));
    paw.point.y = (probe(paw.point.x, paw.point.z, start.y + definition.rootHeight) ?? start.y) + paw.rest.height;
  }
  carry(0);

  /** how far the standing paw left furthest behind is from its rest point, level */
  const lag = () =>
    Math.max(0, ...paws.filter((p) => !p.isSwinging).map((p) => {
      const own = restOf(p);
      const rest = toWorld(own.x, own.z);
      const [x, z] = [p.point.x - rest.x, p.point.z - rest.z];
      const ahead = x * Math.sin(heading) + z * Math.cos(heading);
      // a paw set down ahead is where it should be: only behind and beside count
      return Math.hypot(Math.min(0, ahead), x * Math.cos(heading) - z * Math.sin(heading));
    }));

  const move = (dt: number, input: { x: number; z: number; isSprinting?: boolean }) => {
    const wanted = Math.min(1, Math.hypot(input.x, input.z));
    // the paws come first: the body may not run away from one that waits for its turn
    // eased rather than stopped, so the walk does not stutter
    const maxLag = mix((i) => [TIGER_WALK.maxLag, ...TIGER_RUN.maxLag][i]!);
    const share = Math.min(1, Math.max(0, (maxLag - lag()) / (maxLag * EASE)));
    let facing = 1;
    const before = heading;
    if (wanted > 0.01) {
      const away = Math.atan2(Math.sin(Math.atan2(input.x, input.z) - heading), Math.cos(Math.atan2(input.x, input.z) - heading));
      const step = TIGER_WALK.turnRate * RADIANS * dt;
      heading += Math.min(step, Math.max(-step, away)) * share;
      // turns first where the wanted way lies behind
      facing = Math.max(0.15, Math.cos(away));
    }
    const top = input.isSprinting ? runSpeed : TIGER_WALK.speed;
    const change = (speed > TIGER_WALK.speed || input.isSprinting ? TIGER_RUN.acceleration : TIGER_WALK.acceleration) * dt;
    speed += Math.min(change, Math.max(-change, wanted * facing * top - speed));
    blend = ramp(speed, TIGER_RUN.toTrot) + ramp(speed, TIGER_RUN.toGallop);
    if (speed > 0 && barrier()) speed = 0;
    position.x += Math.sin(heading) * speed * share * dt;
    position.z += Math.cos(heading) * speed * share * dt;
    turning += ((heading - before) / RADIANS / dt - turning) * (1 - Math.exp(-TIGER_BACK.ease * dt));
    return wanted > 0.01;
  };

  const step = (dt: number, isMoving: boolean) => {
    const walking = cadenceFor(gait, Math.min(speed, TIGER_WALK.speed));
    const cadence = mix((i) => (i ? TIGER_GAITS[i]!.cadence : walking));
    const swingFraction = mix((i) => TIGER_GAITS[i]!.swingFraction);
    const stepHeight = mix((i) => TIGER_GAITS[i]!.stepHeight);
    const isUnsettled = paws.some(
      (p) => p.isSwinging || p.point.distanceTo(findFoothold(p, position, heading)) > TIGER_WALK.settleDistance,
    );
    const isWalking = isMoving || speed > 0.02 || isUnsettled;
    if (isWalking) cycle += cadence * dt;
    const swingTime = swingFraction / cadence;
    const stanceTime = (1 - swingFraction) / cadence;
    for (const paw of paws) {
      const phase = mix((i) => TIGER_GAITS[i]!.phases[paw.name]);
      const local = (((cycle - phase) % 1) + 1) % 1;
      // due as the cycle passes its phase
      const isDue = isWalking && local < 0.5 && (paw.local >= 0.5 || (speed < 0.02 && local < swingFraction));
      paw.local = local;
      if (!paw.isSwinging) {
        const isWorth = speed > 0.02 || paw.point.distanceTo(findFoothold(paw, position, heading)) > TIGER_WALK.settleDistance / 2;
        if (!isDue || !isWorth) continue;
        paw.isSwinging = true;
        paw.progress = 0;
        paw.from.copy(paw.point);
        paw.lifted = toBody(paw.point);
      }
      // a swing runs its own time, so a changing gait cannot make a paw jump
      paw.progress = Math.min(1, paw.progress + dt / swingTime);
      const { progress } = paw;
      const eased = progress * progress * (3 - 2 * progress);
      // carried with the body: it lands half a stance ahead of its rest point
      const rest = restOf(paw);
      const land = rest.z + (speed * stanceTime) / 2;
      const point = toWorld(
        paw.lifted.x + (rest.x - paw.lifted.x) * eased,
        paw.lifted.z + (land - paw.lifted.z) * eased,
      );
      const ground = groundUnder(point, paw.from.y - paw.rest.height) + paw.rest.height;
      paw.to.copy(point).setY(ground);
      paw.point.copy(point).setY(paw.from.y + (ground - paw.from.y) * eased + Math.sin(Math.PI * progress) * stepHeight);
      if (progress >= 1) {
        paw.isSwinging = false;
        paw.progress = 0;
        paw.point.copy(paw.to);
      }
    }
    return isWalking;
  };

  let isStanding = true;

  /** set while the jump key is held: 0..1 of the full power */
  let power: number | null = null;
  let jump: Jump | null = null;
  /** of the last landing: seconds since, and how deep it goes */
  let landed = { time: Infinity, depth: 0 };
  const jumper: Jumper = {
    paws, position, height: rootHeight, middle: (frontZ + hindZ) / 2, sight,
    groundAt: (x, z, from) => probe(x, z, from + definition.rootHeight) ?? from,
  };
  /** how far the body is lowered, crouching or absorbing a landing */
  /** how far it has gathered itself for a jump: only as far as it stands, walking legs cannot fold that deep */
  const gathering = () => (power ?? 0) * (1 - stir);
  const measureDip = () => {
    const { time, depth } = landed;
    const { absorb, crouch } = TIGER_JUMP;
    const landing = time < absorb.time ? depth * Math.sin(Math.PI * Math.sqrt(time / absorb.time)) : 0;
    return { crouch: gathering() * crouch, landing };
  };

  /**
   * The jump to the aim, else as far toward it as it can, else straight ahead: the key always makes it jump where there
   * is room at all. However short the key was held, it takes the power the jump needs.
   */
  const planAnyJump = (target: Vector3 | null): Jump | null => {
    const exact = target && planJump(jumper, heading, target, 1, speed);
    if (exact) return exact;
    const [near, far] = TIGER_JUMP.distance;
    const x = position.x + Math.sin(heading) * jumper.middle;
    const z = position.z + Math.cos(heading) * jumper.middle;
    const toward = target ? Math.atan2(target.x - x, target.z - z) : heading;
    const wanted = target ? Math.hypot(target.x - x, target.z - z) : TIGER_JUMP.unaimed;
    const reach = Math.min(far, Math.max(near, wanted));
    for (const share of [0.98, 0.75, 0.5, 0.3]) {
      const distance = Math.max(near + 0.05, reach * share);
      const [px, pz] = [x + Math.sin(toward) * distance, z + Math.cos(toward) * distance];
      const jumpThere = planJump(jumper, heading, new Vector3(px, jumper.groundAt(px, pz, position.y - rootHeight), pz), 1, speed);
      if (jumpThere) return jumpThere;
    }
    return null;
  };

  const isLeg = new Set(segments.filter((s) => s.definition.part === 'leg').map((s) => s.definition.name));
  /** set while on a trunk */
  let climb: Climb | null = null;
  /** a passage between ground, wall and top: body and paws blended from where they are to where they will be */
  interface End {
    position: Vector3;
    turn: Quaternion;
    paws: Vector3[];
  }
  interface How {
    time: number;
    /** height of the leap; without one the paws move one after the other */
    arc?: number;
  }
  let passage: (How & { elapsed: number; from: End; to: End; done: () => void }) | null = null;

  const pass = (to: End, how: How, done: () => void) => {
    const from = { position: position.clone(), turn: orientation.clone(), paws: paws.map((p) => p.point.clone()) };
    passage = { ...how, elapsed: 0, from, to, done };
    for (const paw of paws) Object.assign(paw, { isSwinging: how.arc !== undefined, progress: 0 });
  };

  const smoothed = (t: number) => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
  };

  const travel = (dt: number) => {
    const { from, to, time, arc, done } = passage!;
    passage!.elapsed += dt;
    const share = Math.min(1, passage!.elapsed / time);
    const lift = (arc ?? 0) * Math.sin(Math.PI * share);
    position.lerpVectors(from.position, to.position, smoothed(share)).y += lift;
    orientation.slerpQuaternions(from.turn, to.turn, smoothed(share));
    const { order, clear } = TIGER_CLIMB.step;
    paws.forEach((paw, i) => {
      const [start, end] = [from.paws[i]!, to.paws[i]!];
      if (arc !== undefined) {
        paw.point.lerpVectors(start, end, smoothed(share)).y += lift;
        return;
      }
      // each in its own turn, the others hold
      const progress = share * order.length - order.indexOf(paw.name);
      const isMoving = progress > 0 && progress < 1 && start.distanceTo(end) > 0.02;
      paw.isSwinging = isMoving;
      paw.progress = isMoving ? progress : 0;
      const t = smoothed(progress);
      paw.point.lerpVectors(start, end, t);
      // up first and then over an edge, out first and then down
      const rise = end.y > start.y ? 1 - (1 - t) ** 3 : t ** 3;
      paw.point.y = start.y + (end.y - start.y) * rise + clear * Math.sin(Math.PI * t);
    });
    if (share < 1) return;
    passage = null;
    for (const paw of paws) paw.isSwinging = false;
    done();
  };

  /** the trunk the tiger can leap at, aiming at `point` on a surface facing `normal` */
  const reachableTrunk = (point: Vector3, normal: Vector3): { trunk: Trunk; height: number } | null => {
    if (jump || climb || passage) return null;
    const trunk = findTrunk(sight, point, normal);
    if (!trunk || Math.hypot(point.x - position.x, point.z - position.z) > TIGER_CLIMB.reach + jumper.middle) return null;
    const ground = position.y - rootHeight;
    const [low, high] = TIGER_CLIMB.grip;
    const height = ground + Math.min(high, Math.max(low, point.y - ground - 0.5));
    const there = findTrunk(sight, point.clone().setY(height + 0.5), trunk.out);
    return there && { trunk: there, height };
  };

  const mount = ({ trunk, height }: { trunk: Trunk; height: number }, how: How = TIGER_CLIMB.mount) => {
    speed = 0;
    const to = { position: clingPosition(trunk, height), turn: clingOrientation(trunk), paws: paws.map((p) => holdOf(trunk, p, height)) };
    pass(to, how, () => {
      climb = { trunk, height, cycle: 0, lifted: paws.map((p) => p.point.clone()) };
    });
  };

  /** where the paws rest for a body standing with its hips at `spot`, facing `turn`, on ground about as high as `level` */
  const placesAt = (spot: Vector3, turn: number, level: number) =>
    paws.map((paw) => {
      const point = toWorld(paw.rest.x, paw.rest.z, spot, turn);
      point.y = groundUnder(point, level) + paw.rest.height;
      return point;
    });

  /** passes over to standing at `spot` */
  const standAt = (spot: Vector3, turn: number, places: Vector3[], how: How) => {
    climb = null;
    speed = 0;
    pass({ position: spot, turn: new Quaternion().setFromAxisAngle(UP, turn), paws: places }, how, () => {
      heading = turn;
      height = position.y;
      slope = 0;
      stir = 0;
      turning = 0;
      for (const paw of paws) paw.local = 0.5;
      if ((how.arc ?? 0) > 0.2) landed = { time: 0, depth: TIGER_JUMP.absorb.most * 0.6 };
    });
  };

  /**
   * Over an edge onto ground at `level`, going `inward`, one paw after the other; false where there is not room for all
   * four. Upward the front paws reach over first while the body rears against the face.
   */
  const goOver = (edge: Vector3, inward: Vector3, level: number): boolean => {
    const { over, step } = TIGER_CLIMB;
    const spot = edge.clone().addScaledVector(inward, over.distance).setY(level + rootHeight - TIGER_WALK.crouch);
    const turn = Math.atan2(inward.x, inward.z);
    const places = placesAt(spot, turn, level);
    if (places.some((point, i) => Math.abs(point.y - paws[i]!.rest.height - level) > 0.25)) return false;
    if (level + rootHeight < position.y + 0.1) {
      standAt(spot, turn, places, { time: step.down });
      return true;
    }
    climb = null;
    speed = 0;
    const reared = {
      position: edge.clone().addScaledVector(inward, -0.45).setY(Math.max(position.y, level - 0.4)),
      turn: new Quaternion().setFromAxisAngle(UP, turn).multiply(new Quaternion().setFromAxisAngle(LATERAL, -step.lean * RADIANS)),
      paws: paws.map((paw, i) => (paw.isFront ? places[i]!.clone().addScaledVector(inward, -0.6) : paw.point.clone())),
    };
    pass(reared, { time: step.rear }, () => standAt(spot, turn, places, { time: step.over }));
    return true;
  };

  /** height of the top behind a face, seen from `above`; null where the face goes on higher */
  const topBehind = (point: Vector3, out: Vector3, above: number): number | null => {
    const from = point.clone().addScaledVector(out, -0.25).setY(above);
    const hit = new Vector3();
    return sight.cast(from, from.clone().setY(above - 4), hit) ? hit.y : null;
  };

  /** what bars the way ahead, above what a step takes */
  const barrier = (): { point: Vector3; normal: Vector3; ground: number } | null => {
    const { heights, side, ahead } = TIGER_CLIMB.way;
    const forward = new Vector3(Math.sin(heading), 0, Math.cos(heading));
    const left = new Vector3(forward.z, 0, -forward.x);
    const ground = position.y - rootHeight + TIGER_WALK.crouch;
    for (const above of heights) {
      const hits = [0, -side, side].flatMap((aside) => {
        const from = position.clone().addScaledVector(left, aside).setY(ground + above);
        const point = new Vector3();
        const normal = new Vector3();
        const isHit = sight.cast(from, from.clone().addScaledVector(forward, frontZ + ahead), point, normal);
        return isHit && normal.dot(forward) < -0.5 ? [{ point, normal, ground }] : [];
      });
      // a single twig is no wall
      if (hits.length > 1) return hits[0]!;
    }
    return null;
  };

  /** walking into something tall it goes up it, walking over a high edge it hops down; true if it did */
  const meetTerrain = (input: MoveInput): boolean => {
    const forward = new Vector3(Math.sin(heading), 0, Math.cos(heading));
    if (input.x * forward.x + input.z * forward.z < 0.5) return false;
    const { way } = TIGER_CLIMB;
    const met = barrier();
    if (met) {
      const out = met.normal.clone().setY(0).normalize();
      const { step, wallGrip } = TIGER_CLIMB;
      const top = topBehind(met.point, out, met.ground + step.direct);
      if (top !== null) return goOver(met.point, out.clone().negate(), top);
      const height = met.ground + wallGrip;
      const trunk = findTrunk(sight, met.point.clone().setY(height + 0.4), out);
      if (trunk) mount({ trunk, height }, { time: step.mount });
      return trunk !== null;
    }
    const ground = position.y - rootHeight + TIGER_WALK.crouch;
    const edge = position.clone().addScaledVector(forward, frontZ + way.ahead);
    const below = probe(edge.x, edge.z, position.y);
    if (below === null || ground - below < way.drop) return false;
    return goOver(position.clone().addScaledVector(forward, frontZ), forward, below);
  };

  /** down to stand on the ground, the hips `distance` from the bark, facing `turn` */
  const leave = (trunk: Trunk, distance: number, isTurned: boolean, how: { time: number; arc: number }) => {
    const spot = trunk.axis.clone().addScaledVector(trunk.out, trunk.radius + distance);
    const turn = isTurned ? Math.atan2(trunk.out.x, trunk.out.z) : Math.atan2(-trunk.out.x, -trunk.out.z);
    const ground = probe(spot.x, spot.z, climb!.height + definition.rootHeight) ?? trunk.axis.y;
    spot.y = ground + rootHeight - TIGER_WALK.crouch;
    standAt(spot, turn, placesAt(spot, turn, ground), how);
  };

  const jumpOff = () => leave(climb!.trunk, TIGER_CLIMB.leapOff.distance, true, TIGER_CLIMB.leapOff);

  const scale = (dt: number, input: MoveInput) => {
    // up: pushing into the wood, or forward as the camera sees it
    const toward = climb!.trunk.out;
    const into = -(input.x * toward.x + input.z * toward.z);
    const look = input.facing ?? { x: -toward.x, z: -toward.z };
    const ahead = input.x * look.x + input.z * look.z;
    const way = into > 0.5 || ahead > 0.5 ? 1 : into < -0.5 || ahead < -0.5 ? -1 : 0;
    if (!updateClimb(climb!, paws, sight, way, dt)) {
      jumpOff();
      return;
    }
    // the top of the wall is within reach: over it
    if (way > 0 && climb!.trunk.radius === TIGER_CLIMB.wall.radius) {
      const { trunk } = climb!;
      const face = trunk.axis.clone().addScaledVector(trunk.out, trunk.radius);
      const top = topBehind(face, trunk.out, climb!.height + TIGER_CLIMB.step.within);
      if (top !== null && goOver(face.setY(top), trunk.out.clone().negate(), top)) return;
    }
    position.copy(clingPosition(climb!.trunk, climb!.height));
    orientation.copy(clingOrientation(climb!.trunk));
    const { axis, out, radius } = climb!.trunk;
    heading = Math.atan2(-out.x, -out.z);
    // hind paws at the ground: it steps off backwards
    const foot = probe(axis.x + out.x * (radius + 0.3), axis.z + out.z * (radius + 0.3), climb!.height + 0.5);
    if (way <= 0 && foot !== null && climb!.height - foot < TIGER_CLIMB.grip[0] * 0.5) {
      leave(climb!.trunk, TIGER_CLIMB.stepBack, false, TIGER_CLIMB.dismount);
    }
  };

  /** on the trunk and on the way there and back: legs reach for their paws, nothing else moves the back */
  const poseFree = (posed: JointAngles): SegmentPose[] => {
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const { definition: { name } } of segments) {
      const own = posed[name] ?? posed[groupOf(name)];
      if (own && !isLeg.has(name)) moved[name] = { ...own };
    }
    // looks up the trunk past its own shoulders
    for (const { name } of neck) moved[name] = add(moved[name], { bend: -20 / neck.length });
    for (const [name, own] of Object.entries(computeTail(tail.swing, tail.lift))) moved[name] = add(moved[name], own);
    const unposed = computePose(segments, moved, position, orientation);
    const angles: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const paw of paws) {
      const goal = { target: paw.point.clone(), blade: 0, slide: 0, ...TIGER_CLIMB.fold[paw.isFront ? 'front' : 'hind'] };
      for (let pass = 0; pass < AIM_PASSES; pass++) {
        solveLegAngles(segments, unposed, paw.chain, goal, angles);
        if (pass === AIM_PASSES - 1) break;
        goal.target.add(paw.point).sub(computeChain(unposed, paw.chain, angles, position, orientation));
      }
    }
    return computePose(segments, { ...moved, ...angles }, position, orientation);
  };

  const fly = (dt: number, isHeld: boolean, isSprinting: boolean) => {
    const { heading: turned, pitch: nose, impact } = updateJump(jumper, jump!, dt);
    heading = turned;
    balance(dt, 0, (nose / RADIANS) * TIGER_BACK.counter.pitch);
    orientation.setFromAxisAngle(UP, heading).multiply(new Quaternion().setFromAxisAngle(LATERAL, pitch + nose));
    stir = 0;
    turning = 0;
    if (!impact) return;
    const { perSpeed, most } = TIGER_JUMP.absorb;
    jump = null;
    landed = { time: 0, depth: Math.min(most, impact.falling * perSpeed) };
    // runs on only while the way is held; settles from where the flight left the body
    speed = isHeld ? Math.min(impact.level, isSprinting ? runSpeed : TIGER_WALK.speed) : 0;
    blend = ramp(speed, TIGER_RUN.toTrot) + ramp(speed, TIGER_RUN.toGallop);
    // straight into its stride
    stir = isHeld ? 1 : 0;
    height = position.y;
    slope = 0;
    for (const paw of paws) paw.local = 0.5;
  };

  /** where the toe joint of one leg ends up with these angles */
  const computeChain = (unposed: readonly SegmentPose[], chain: LegChain, angles: JointAngles, root: Vector3, turn: Quaternion): Vector3 => {
    const own = new Set([chain.blade, chain.upper, chain.lower, chain.meta, chain.toes]);
    const leg = segments.map((s, i) => (own.has(i) ? angles[s.id] : undefined));
    return computePose(segments, Object.fromEntries(segments.flatMap((s, i) => (leg[i] ? [[s.id, leg[i]]] : []))), root, turn, unposed, own)[chain.toes]!.start;
  };

  /** 0 to 1 and back over the stance of a paw */
  const stanceArc = (name: Paw['name']) => {
    const swingFraction = mix((i) => TIGER_GAITS[i]!.swingFraction);
    const since = (((cycle - mix((i) => TIGER_GAITS[i]!.phases[name]) - swingFraction) % 1) + 1) % 1;
    return since < 1 - swingFraction ? Math.sin((Math.PI * since) / (1 - swingFraction)) : 0;
  };

  const neck = segments.filter((s) => s.definition.part === 'neck').map((s) => s.definition);
  const skull = segments.findIndex((s) => s.id === 'skull');
  /** turns neck and skull against the trunk, so the head stays where and how it would be with a still back */
  const steadyHead = (moved: Record<string, NonNullable<JointAngles[string]>>, still: JointAngles, stillTurn: Quaternion, root: Vector3, turn: Quaternion) => {
    const wanted = computePose(segments, still, position, stillTurn)[skull]!;
    const reach = neck.reduce((sum, { length, direction }) => sum + length * Math.cos(direction * RADIANS), 0);
    for (let pass = 0; pass < AIM_PASSES; pass++) {
      const got = computePose(segments, moved, root, turn)[skull]!;
      const off = got.start.clone().sub(wanted.start);
      const left = off.x * Math.cos(heading) - off.z * Math.sin(heading);
      // every segment of the neck takes its share
      for (const { name } of neck) {
        moved[name] = add(moved[name], {
          bend: Math.atan(off.y / reach) / RADIANS / neck.length,
          side: Math.atan(left / reach) / RADIANS / neck.length,
        });
      }
    }
    // and the skull keeps looking the same way
    const got = computePose(segments, moved, root, turn)[skull]!;
    const error = got.orientation.clone().invert().multiply(wanted.orientation);
    const euler = new Euler().setFromQuaternion(error, 'XZY');
    moved.skull = add(moved.skull, { bend: euler.x / RADIANS, twist: euler.y / RADIANS, side: euler.z / RADIANS });
  };

  /** joint angles that hold the paws where they are */
  const pose = (posed: JointAngles = {}): SegmentPose[] => {
    if (climb || passage) return poseFree(posed);
    // what is set for a chain holds for each of its segments
    const body = Object.fromEntries(
      segments.flatMap(({ definition: { name } }) => {
        const own = posed[name] ?? posed[groupOf(name)];
        return own && !isLeg.has(name) ? [[name, own]] : [];
      }),
    );
    const walkShare = Math.max(0, 1 - blend);
    const motion = computeBackMotion(cycle, (walkShare * stir * backMotion) / (1 + Math.abs(turning) / TIGER_BACK.turnCalm));
    const curve = computeCurve(turning * backMotion);
    const run = computeRunMotion(cycle, blend);
    const dip = measureDip();
    const root = position.clone().setY(position.y + motion.rise + run.rise * stir - dip.crouch - dip.landing);
    // rounded while it gathers itself and as it takes the landing
    const gathered = gathering() * TIGER_JUMP.bend.crouch + dip.landing * TIGER_JUMP.bend.dip;
    const swayed = orientation.clone()
      .multiply(new Quaternion().setFromAxisAngle(UP, (motion.yaw + curve.yaw) * -RADIANS))
      .multiply(new Quaternion().setFromAxisAngle(FORWARD, motion.roll * RADIANS))
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, (run.pitch * backMotion - gathered * HIP_SHARE) * RADIANS));
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(body)) moved[name] = { ...own };
    for (const [name, own] of Object.entries(motion.angles)) moved[name] = add(moved[name], own);
    for (const [name, own] of Object.entries(computeTail(tail.swing, tail.lift))) moved[name] = add(moved[name], own);
    for (const [name, own] of Object.entries(run.angles)) moved[name] = add(moved[name], { bend: own.bend * backMotion });
    // the head is held steady about where the curved spine puts it
    const still: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(body)) still[name] = { ...own };
    for (const [chain, own] of Object.entries(curve.angles)) {
      // the neck shares its bend among its segments
      const names = chain === 'neck' ? neck.map((s) => s.name) : [chain];
      for (const name of names) {
        const part = { side: own.side / names.length };
        still[name] = add(still[name], part);
        moved[name] = add(moved[name], part);
      }
    }
    const curved = orientation.clone().multiply(new Quaternion().setFromAxisAngle(UP, curve.yaw * -RADIANS));
    for (const [name, share] of [['lowerBack', 1], ['chest', 0.5], ['tail1', -1]] as const) {
      moved[name] = add(moved[name], { bend: gathered * share });
    }
    steadyHead(moved, still, curved, root, swayed);
    const unposed = computePose(segments, moved, root, swayed);
    const angles: Record<string, NonNullable<JointAngles[string]>> = {};
    const lifts: Record<string, number> = {};
    for (const paw of paws) {
      // the blade comes up over the back while its leg carries
      if (paw.isFront) lifts[paw.name] = paw.isSwinging ? 0 : TIGER_BACK.bladeLift * stir * backMotion * stanceArc(paw.name);
    }
    const back = new Vector3(-Math.sin(heading), 0, -Math.cos(heading));
    for (const paw of paws) {
      const curl = TIGER_WALK.swingCurl[paw.isFront ? 'front' : 'hind'];
      const fold = paw.isSwinging ? Math.sin(Math.PI * paw.progress) : 0;
      const own = restOf(paw);
      const rest = toWorld(own.x, own.z);
      const behind = back.dot(new Vector3(paw.point.x - rest.x, 0, paw.point.z - rest.z));
      // toes stay level whatever the trunk does
      const lean = -slope / RADIANS;
      const goal = {
        target: paw.point.clone(),
        blade: behind * TIGER_WALK.blade.turn,
        slide: -behind * TIGER_WALK.blade.slide - (lifts[paw.name] ?? 0),
        meta: curl.meta * fold + behind * TIGER_WALK.heelLift - lean,
        toes: curl.toes * fold - lean,
      };
      // the solver takes the leg as flat: aim again by what is left over
      for (let pass = 0; pass < AIM_PASSES; pass++) {
        solveLegAngles(segments, unposed, paw.chain, goal, angles);
        if (pass === AIM_PASSES - 1) break;
        const toe = computeChain(unposed, paw.chain, angles, root, swayed);
        goal.target.add(paw.point).sub(toe);
      }
      // a standing tiger can still be posed by hand
      if (!isStanding) continue;
      const { blade, upper, lower, meta, toes } = paw.chain;
      for (const index of [blade, upper, lower, meta, toes].filter((i) => i !== undefined)) {
        const { id, definition: { name } } = segments[index]!;
        const extra = posed[name];
        if (!extra) continue;
        const own = angles[id] ?? {};
        angles[id] = {
          bend: (own.bend ?? 0) + (extra.bend ?? 0),
          twist: extra.twist ?? 0,
          side: (own.side ?? 0) + (extra.side ?? 0),
          slide: (own.slide ?? 0) + (extra.slide ?? 0),
        };
      }
    }
    return computePose(segments, { ...moved, ...angles }, root, swayed);
  };

  return {
    paws: paws as readonly Paw[],
    position: position as Readonly<Vector3>,
    get heading() {
      return heading;
    },
    get isStanding() {
      return isStanding;
    },
    pose,
    setBackMotion(amount: number): void {
      backMotion = amount;
    },
    /** 0 walk, 1 trot, 2 gallop, and between */
    get gait() {
      return blend;
    },
    get speed() {
      return speed;
    },
    /** meters per second when sprinting */
    setRunSpeed(value: number): void {
      runSpeed = value;
    },
    get isAirborne() {
      return jump !== null || passage !== null;
    },
    get isClimbing() {
      return climb !== null;
    },
    /** how far the body is lowered after a landing, meters */
    get dip() {
      return measureDip().landing;
    },
    /** holds the jump key: builds up power */
    charge(): void {
      if (!jump && !passage) power ??= 0;
    },
    cancelCharge(): void {
      power = null;
    },
    canJump(target: Vector3, normal?: Vector3): boolean {
      if (climb || passage) return false;
      if (normal && findTrunk(sight, target, normal)) return reachableTrunk(target, normal) !== null;
      return !jump && planJump(jumper, heading, target, power ?? 1, speed) !== null;
    },
    /** lets go of the jump key: jumps to `target` if it can get there */
    release(target: Vector3 | null = null, normal?: Vector3): boolean {
      const held = power;
      power = null;
      if (jump || passage || held === null) return false;
      if (climb) {
        jumpOff();
        return true;
      }
      const wood = target && normal ? reachableTrunk(target, normal) : null;
      if (wood) {
        mount(wood);
        return true;
      }
      jump = planAnyJump(target);
      return jump !== null;
    },
    update(dt: number, input: MoveInput): void {
      if (power !== null) power = Math.min(1, power + dt / TIGER_JUMP.chargeTime);
      landed.time += dt;
      if (passage) {
        travel(dt);
        return;
      }
      if (climb) {
        scale(dt, input);
        return;
      }
      if (jump) {
        fly(dt, Math.hypot(input.x, input.z) > 0.01, input.isSprinting === true);
        return;
      }
      if (power === null && meetTerrain(input)) return;
      const isMoving = move(dt, input);
      const braking = dt > 0 ? (lastSpeed - speed) / dt : 0;
      lastSpeed = speed;
      const pull = turning * RADIANS * Math.max(0, speed - TIGER_WALK.speed);
      balance(dt, pull * TIGER_BACK.counter.swing, braking * TIGER_BACK.counter.brake);
      isStanding = !step(dt, isMoving);
      stir += ((isStanding ? 0 : 1) - stir) * (1 - Math.exp(-TIGER_BACK.ease * dt));
      carry(dt);
    },
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      const planned = jump ? [jump.from, jump.path.from, ...jump.lifted, ...jump.landing] : [];
      const ways = passage ? [passage.from, passage.to].flatMap((end) => [end.position, ...end.paws]) : [];
      const wood = climb ? [climb.trunk.axis, ...climb.lifted] : [];
      for (const point of [position, ...ways, ...wood, ...planned, ...paws.flatMap((p) => [p.point, p.from, p.to])]) {
        point.x -= x;
        point.z -= z;
      }
    },
  };
}
