/**
 * The one step planner for every body with any number of legs: when a standing foot lifts, where it finds a foothold,
 * how long it swings and along which path. Bodies differ by the data they pass in: their limbs, gait and phases.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { dampShare } from './math';
import type { Surface } from './surface';
import { createStepTurn, takeStepInTurn, type StepTurn } from './gait';
import type { GaitDefinition } from '../shared/creature-definition';

/** cycles a foot stands before a stretched leg may lift it out of turn, so it does not flutter */
const STAND = 0.15;
/** cycles before its turn within which a forced step counts as that turn */
const SOON = 0.38;
/** share of a swing after which the foot keeps to its surface */
const COMMITTED = 0.5;
/** surfaces whose normals agree less than this (cosine) are different ones */
const OTHER_SURFACE = 0.7;
/** how fast a swinging foot turns toward a foothold that moved, per second */
const RETARGET_RATE = 30;
/** shares of a swing looked ahead for obstacles: one spot of it, or all of it */
const LOOK_AHEAD = [0.25];
const CLEARING = [-0.12, -0.06, 0, 0.06, 0.12, 0.18, 0.25, 0.32];
/** how fast a foot rises over an obstacle, as a share of the fastest it moves */
const RISE_SHARE = 0.45;
/** where a leg stands comfortably when its spot is out of reach, or right under its joint: shares of its length */
const COMFORTABLE = 0.85;
const UNFOLDED = 0.75;

/** A limb as the planner sees it at one moment, world. */
export interface Limb {
  /** where the leg is mounted */
  joint: Vector3;
  /** the point of the body the foothold is looked for from */
  body: Vector3;
  /** where the foot belongs under the body, and where it is looked for: ahead of that by what the body will travel */
  home: Vector3;
  place: Vector3;
  up: Vector3;
  /** orientation of the part of the body that carries the leg */
  frame: Quaternion;
  /** of that part above the floor */
  height: number;
  /** of the toe joint above the ground */
  sole: number;
  /** of the whole leg, and the shares of it the foot stays between */
  length: number;
  most: number;
  least: number;
  /** how far above its path a swinging foot looks for what is in the way */
  clearance: number;
  /** how far the digits reach ahead of the toe joint: a foothold stays that far off what rises there */
  toe?: number;
}

export const createLimb = (data: Pick<Limb, 'height' | 'sole' | 'length' | 'most' | 'least' | 'clearance' | 'toe'>): Limb => ({
  joint: new Vector3(), body: new Vector3(), home: new Vector3(), place: new Vector3(), up: new Vector3(0, 1, 0),
  frame: new Quaternion(), ...data,
});

const eye = new Vector3();
const toeWay = new Vector3();
const toeEnd = new Vector3();
const toeHit = new Vector3();
/** up share of a normal from which the ground counts as level */
const LEVEL = 0.7;
const base = new Vector3();
const out = new Vector3();
const hit = new Vector3();
const hitNormal = new Vector3();

/** the surface point nearest to `near`, seen from `from`, with its normal */
function findClosest(surface: Surface, near: Vector3, from: Vector3, point: Vector3, normal: Vector3): boolean {
  const distance = surface.awayFrom(near, out);
  if (distance === null) return false;
  hit.copy(near).addScaledVector(out, -distance);
  // a little past it, so the ray does not stop short
  hit.addScaledVector(eye.subVectors(hit, from).normalize(), 0.02);
  return surface.cast(from, hit, point, normal);
}

/**
 * The toe joint of a foot standing at the place of its limb. False with no surface in reach of the leg: `point` is then
 * the place itself.
 */
/** moves a foothold on level ground back from what rises where the digits would lie */
function keepToesClear(surface: Surface, { frame, toe }: Limb, point: Vector3, normal: Vector3): void {
  if (!toe || normal.y < LEVEL) return;
  toeWay.set(0, 0, 1).applyQuaternion(frame);
  toeEnd.copy(point).addScaledVector(toeWay, toe);
  if (surface.cast(point, toeEnd, toeHit)) point.addScaledVector(toeWay, toeHit.distanceTo(point) - toe);
}

export function findFoothold(surface: Surface, limb: Limb, point: Vector3, normal: Vector3): boolean {
  const { joint, body, place, up, height, sole, length } = limb;
  const most = length * limb.most;
  const least = length * limb.least;
  const reach = base.subVectors(place, body);
  // beside a trunk or beam, or past an edge: around it to whatever is nearest
  if (surface.findFoothold(body, up, reach, height, joint, length, point, normal) ||
    findClosest(surface, place, joint, point, normal)) {
    point.addScaledVector(normal, sole);
    keepToesClear(surface, limb, point, normal);
    const far = point.distanceTo(joint);
    if (far <= most && far >= least) return true;
    // too far or right under the joint: the nearest spot of the surface the leg stands on comfortably
    if (far < least) base.copy(joint).addScaledVector(up, -length * UNFOLDED);
    else base.copy(point).sub(joint).setLength(length * COMFORTABLE).add(joint);
    if (findClosest(surface, base, joint, base, hitNormal)) {
      base.addScaledVector(hitNormal, sole);
      const near = base.distanceTo(joint);
      if (near <= most && near >= least) {
        point.copy(base);
        normal.copy(hitNormal);
        keepToesClear(surface, limb, point, normal);
        return true;
      }
    }
  }
  point.copy(place);
  normal.copy(up);
  return false;
}

export interface Stepper {
  /** its turns to step */
  turn: StepTurn;
  /** cycles since it last lifted, and how many that swing was to take */
  swung: number;
  swingCycles: number;
  /** where the leg currently finds ground */
  foothold: Vector3;
  footholdNormal: Vector3;
  hasGround: boolean;
  /** where the swing is heading: follows the foothold, but never leaps after it */
  swingEnd: Vector3;
  isAimed: boolean;
  /** foot position at liftoff, from the place under the body, in body space */
  liftoff: Vector3;
  /** share of the swing done, and its seconds */
  progress: number;
  duration: number;
  /** how far a swinging foot is raised over what lies in its way */
  over: number;
}

export const createStepper = (swingCycles = 0): Stepper => ({
  turn: createStepTurn(), swung: 0, swingCycles,
  foothold: new Vector3(), footholdNormal: new Vector3(0, 1, 0), hasGround: false,
  swingEnd: new Vector3(), isAimed: false, liftoff: new Vector3(), progress: 0, duration: 0, over: 0,
});

/** Starts a swing of `duration` seconds from `liftoff`; it takes its aim from the first foothold it finds. */
export function liftFoot(stepper: Stepper, duration: number): void {
  stepper.progress = 0;
  stepper.over = 0;
  stepper.duration = duration;
  stepper.isAimed = false;
}

export interface Swinging {
  dt: number;
  /** gait cycles per second */
  cadence: number;
  /** seconds the foot will stand, to place it that far ahead */
  stance: number;
  stepHeight: number;
  /** 0 a walking arc; 1 a runner's: the foot first stays behind and comes up high, then swings through */
  kick?: number;
  /** fastest the foot and its aim move, meters per second */
  fastest: number;
  /** how close to its foothold the aim has to be for the foot to come down */
  settle: number;
  /** the body waits for this foot: its foothold has to be in reach already now */
  isAwaited: boolean;
  /** look all along the next part of a swing, not at one spot of it, for what a foot has to get over */
  isClearing: boolean;
  /** a foothold planned ahead, on level ground: taken instead of looking for one */
  target?: Vector3 | null;
}

const held = new Vector3();
const heldNormal = new Vector3();
const landHome = new Vector3();
const landFrame = new Quaternion();
const inverse = new Quaternion();
const aim = new Vector3();
const offset = new Vector3();
const change = new Vector3();
/** a runner's foot: how much later it comes forward and how much earlier it is highest; it also stays high longer */
const KICK_LAG = 0.35;
const KICK_EARLY = 0.3;
const soon = new Vector3();
const under = new Vector3();
const before = new Vector3();

/**
 * One tick of a swing of `foot`: an arc carried with the body to the foothold, over whatever lies on the way. `limbAt`
 * gives the limb `ahead` seconds from now, looking `shift` seconds of travel further. True once the foot is down.
 */
export function swingFoot(
  surface: Surface, stepper: Stepper, foot: Vector3, limbAt: (ahead: number, shift: number) => Limb, swinging: Swinging,
): boolean {
  const { dt, cadence, stance, stepHeight, kick = 0, fastest, settle, isAwaited, isClearing, target } = swinging;
  const { foothold, footholdNormal, swingEnd, liftoff } = stepper;
  stepper.progress = Math.min(1, stepper.progress + dt / stepper.duration);
  stepper.swung += cadence * dt;
  const t = stepper.progress;
  const left = (1 - t) * stepper.duration;
  held.copy(foothold);
  heldNormal.copy(footholdNormal);
  const hadGround = stepper.hasGround;

  let limb = limbAt(left, stance / 2);
  landHome.copy(limb.home);
  landFrame.copy(limb.frame);
  let isFound = findFoothold(surface, limb, foothold, footholdNormal);
  limb = limbAt(0, 0);
  if (!isFound || (isAwaited && limb.joint.distanceTo(foothold) > limb.length * limb.most)) {
    landHome.copy(limb.home);
    landFrame.copy(limb.frame);
    isFound = findFoothold(surface, limb, foothold, footholdNormal);
  }
  if (target) {
    foothold.copy(target).addScaledVector(limb.up, limb.sole);
    footholdNormal.copy(limb.up);
    isFound = true;
  }
  stepper.hasGround = isFound;
  // late in a swing the foot stays with its surface: a foothold that switches to another one is ignored
  if (t > COMMITTED && hadGround && limb.joint.distanceTo(held) <= limb.length &&
    (Math.abs(held.dot(limb.up) - foothold.dot(limb.up)) > limb.height / 2 || heldNormal.dot(footholdNormal) < OTHER_SURFACE)) {
    foothold.copy(held);
    footholdNormal.copy(heldNormal);
    stepper.hasGround = true;
  }
  const most = fastest * dt;
  if (!stepper.isAimed) swingEnd.copy(foothold);
  else {
    const share = Math.max(dampShare(RETARGET_RATE, dt), dt / (left + dt));
    swingEnd.add(change.subVectors(foothold, swingEnd).multiplyScalar(share).clampLength(0, most));
  }
  stepper.isAimed = true;

  aim.subVectors(swingEnd, landHome).applyQuaternion(inverse.copy(landFrame).invert());
  const { home, up, frame, sole, clearance } = limb;
  // the arc is carried with the body, so a swinging foot never trails behind a fast creature
  const arc = (progress: number, target: Vector3): Vector3 => {
    offset.copy(aim).lerp(liftoff, 1 - MathUtils.smoothstep(progress ** (1 + KICK_LAG * kick), 0, 1)).applyQuaternion(frame);
    // squared: it leaves the ground and comes down onto it at no speed
    return target.copy(home).add(offset).addScaledVector(up, Math.sin(Math.PI * progress ** (1 - KICK_EARLY * kick)) ** (2 - kick) * stepHeight);
  };
  // over an obstacle, not through it: looked for a little ahead, so the foot rises in time
  let needed = 0;
  for (const further of isClearing ? CLEARING : LOOK_AHEAD) {
    arc(Math.min(1, t + further), soon);
    under.copy(soon).addScaledVector(up, clearance);
    if (surface.cast(under, soon, hit)) needed = Math.max(needed, hit.sub(soon).dot(up) + sole);
  }
  stepper.over += MathUtils.clamp(needed - stepper.over, -most * RISE_SHARE, most * RISE_SHARE);
  before.copy(foot);
  arc(t, foot).addScaledVector(up, stepper.over * Math.min(1, 4 * (1 - t)));
  const distance = surface.awayFrom(foot, out);
  if (distance !== null && distance < sole) foot.addScaledVector(out, sole - distance);
  foot.sub(before).clampLength(0, most).add(before);
  // a foot whose foothold is still on the move swings on until it is there
  if (t < 1 || swingEnd.distanceTo(foothold) > settle || foot.distanceTo(swingEnd) > most) return false;
  foot.copy(swingEnd);
  return true;
}

export interface StepState {
  cycle: number;
  phase: number;
  /** cycles gone by since the last look */
  passed: number;
  /** away from where it belongs, or its body is on the way */
  isWanted: boolean;
  /** nothing under it: it has nothing to wait for */
  isLost: boolean;
  /** further from its joint than the leg is long: it lifts out of turn, but not out of line with its neighbors */
  isStretched: boolean;
  /** its joints no longer get the leg to it: it is torn off, whatever its neighbors do */
  isMissed?: boolean;
  /** lifting just before its turn, it swings the longer and comes down on the beat: two legs take turns evenly */
  keepsBeat?: boolean;
}

/** How long the swing that starts now takes, in cycles, or null while the foot stays down. */
export function planStep(
  stepper: Stepper, gait: Pick<GaitDefinition, 'swingFraction' | 'isOverlapping'>, state: StepState,
  neighbors: readonly (readonly [number, number])[], isSwinging: (leg: number) => boolean, i: number,
): number | null {
  const { cycle, phase, passed, isWanted, isLost, isStretched, isMissed = false, keepsBeat = false } = state;
  stepper.swung += passed;
  const taken = takeStepInTurn(stepper.turn, gait, cycle, phase, isWanted, neighbors, isSwinging, i);
  let { cycles } = taken;
  if (cycles === null && (isLost || isMissed || (isStretched && !taken.isHeld && stepper.swung - stepper.swingCycles > STAND))) {
    cycles = gait.swingFraction;
    stepper.turn.isWaiting = false;
    // coming just before its turn, this step stands for that one: else it would set down and lift right again
    const next = Math.ceil(cycle - phase);
    const early = next - (cycle - phase);
    if (early < SOON) {
      stepper.turn.taken = next;
      if (keepsBeat) cycles += early;
    }
  }
  if (cycles !== null) [stepper.swung, stepper.swingCycles] = [0, cycles];
  return cycles;
}
