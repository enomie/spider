/** Standing and walking: moves the body, places the paws and poses the legs to them. */
import { Quaternion, Vector3 } from 'three';
import { cadenceFor, swingProgress } from '../../core/gait';
import { TIGER_WALK } from '../shared/tiger-walk';
import type { SkeletonDefinition } from '../shared/skeleton-definition';
import { findLegChain, solveLegAngles, type LegChain } from './leg-ik';
import { computePose, levelPitch, measureGroundOffset, type JointAngles, type Segment, type SegmentPose } from './skeleton';

const RADIANS = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const LATERAL = new Vector3(1, 0, 0);
/** how fast height and pitch follow the ground, per second */
const SETTLE_RATE = 8;
const AIM_PASSES = 3;
/** part of the allowed lag over which the body slows down */
const EASE = 0.3;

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
}

export function createLocomotion(definition: SkeletonDefinition, segments: readonly Segment[], probe: GroundProbe, start = new Vector3()) {
  const { gait, phases } = TIGER_WALK;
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
      isSwinging: false, progress: 0,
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
  const orientation = new Quaternion();

  const toWorld = (x: number, z: number, at = position, turn = heading) =>
    new Vector3(x, 0, z).applyAxisAngle(UP, turn).add(new Vector3(at.x, 0, at.z));
  /** ground under a point, `fallback` where the probe finds none */
  const groundUnder = (point: Vector3, fallback: number) => probe(point.x, point.z, fallback + definition.rootHeight) ?? fallback;
  /** the foothold of a paw for a body standing at `at`, facing `turn` */
  const findFoothold = (paw: Paw, at: Vector3, turn: number): Vector3 => {
    const point = toWorld(paw.rest.x, paw.rest.z, at, turn);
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
      const rest = toWorld(p.rest.x, p.rest.z);
      const [x, z] = [p.point.x - rest.x, p.point.z - rest.z];
      const ahead = x * Math.sin(heading) + z * Math.cos(heading);
      // a paw set down ahead is where it should be: only behind and beside count
      return Math.hypot(Math.min(0, ahead), x * Math.cos(heading) - z * Math.sin(heading));
    }));

  const move = (dt: number, input: { x: number; z: number }) => {
    const wanted = Math.min(1, Math.hypot(input.x, input.z));
    // the paws come first: the body may not run away from one that waits for its turn
    // eased rather than stopped, so the walk does not stutter
    const share = Math.min(1, Math.max(0, (TIGER_WALK.maxLag - lag()) / (TIGER_WALK.maxLag * EASE)));
    let facing = 1;
    if (wanted > 0.01) {
      const away = Math.atan2(Math.sin(Math.atan2(input.x, input.z) - heading), Math.cos(Math.atan2(input.x, input.z) - heading));
      const step = TIGER_WALK.turnRate * RADIANS * dt;
      heading += Math.min(step, Math.max(-step, away)) * share;
      // turns first where the wanted way lies behind
      facing = Math.max(0.15, Math.cos(away));
    }
    const change = TIGER_WALK.acceleration * dt;
    speed += Math.min(change, Math.max(-change, wanted * facing * TIGER_WALK.speed - speed));
    position.x += Math.sin(heading) * speed * share * dt;
    position.z += Math.cos(heading) * speed * share * dt;
    return wanted > 0.01;
  };

  const step = (dt: number, isMoving: boolean) => {
    const cadence = cadenceFor(gait, speed);
    const isUnsettled = paws.some(
      (p) => p.isSwinging || p.point.distanceTo(findFoothold(p, position, heading)) > TIGER_WALK.settleDistance,
    );
    const isWalking = isMoving || speed > 0.02 || isUnsettled;
    if (isWalking) cycle += cadence * dt;
    const swingTime = gait.swingFraction / cadence;
    const stanceTime = (1 - gait.swingFraction) / cadence;
    for (const paw of paws) {
      const progress = isWalking ? swingProgress(gait, cycle, phases[paw.name]) : null;
      if (!paw.isSwinging) {
        const isDue = progress !== null && progress < 0.5;
        const isWorth = speed > 0.02 || paw.point.distanceTo(findFoothold(paw, position, heading)) > TIGER_WALK.settleDistance / 2;
        if (!isDue || !isWorth) continue;
        paw.isSwinging = true;
        paw.from.copy(paw.point);
      }
      // a swing ends when its share of the cycle is over
      if (progress === null || progress < paw.progress) {
        paw.isSwinging = false;
        paw.progress = 0;
        paw.point.copy(paw.to);
        continue;
      }
      paw.progress = progress;
      // where the body will be halfway through the coming stance
      const ahead = speed * (swingTime * (1 - progress) + stanceTime / 2);
      const at = position.clone().add(new Vector3(Math.sin(heading) * ahead, 0, Math.cos(heading) * ahead));
      paw.to.copy(findFoothold(paw, at, heading));
      const eased = progress * progress * (3 - 2 * progress);
      paw.point.lerpVectors(paw.from, paw.to, eased);
      paw.point.y += Math.sin(Math.PI * progress) * gait.stepHeight;
    }
    return isWalking;
  };

  let isStanding = true;

  /** where the toe joint of one leg ends up with these angles */
  const computeChain = (unposed: readonly SegmentPose[], chain: LegChain, angles: JointAngles): Vector3 => {
    const own = new Set([chain.blade, chain.upper, chain.lower, chain.meta, chain.toes]);
    const leg = segments.map((s, i) => (own.has(i) ? angles[s.id] : undefined));
    return computePose(segments, Object.fromEntries(segments.flatMap((s, i) => (leg[i] ? [[s.id, leg[i]]] : []))), position, orientation, unposed, own)[chain.toes]!.start;
  };

  /** joint angles that hold the paws where they are */
  const pose = (posed: JointAngles = {}): SegmentPose[] => {
    const isLeg = new Set(segments.filter((s) => s.definition.part === 'leg').map((s) => s.definition.name));
    const body = Object.fromEntries(Object.entries(posed).filter(([name]) => !isLeg.has(name)));
    const unposed = computePose(segments, body, position, orientation);
    const angles: Record<string, NonNullable<JointAngles[string]>> = {};
    const back = new Vector3(-Math.sin(heading), 0, -Math.cos(heading));
    for (const paw of paws) {
      const curl = TIGER_WALK.swingCurl[paw.isFront ? 'front' : 'hind'];
      const fold = paw.isSwinging ? Math.sin(Math.PI * paw.progress) : 0;
      const rest = toWorld(paw.rest.x, paw.rest.z);
      const behind = back.dot(new Vector3(paw.point.x - rest.x, 0, paw.point.z - rest.z));
      // toes stay level whatever the trunk does
      const lean = -slope / RADIANS;
      const goal = {
        target: paw.point.clone(),
        blade: behind * TIGER_WALK.blade.turn,
        slide: -behind * TIGER_WALK.blade.slide,
        meta: curl.meta * fold + behind * TIGER_WALK.heelLift - lean,
        toes: curl.toes * fold - lean,
      };
      // the solver takes the leg as flat: aim again by what is left over
      for (let pass = 0; pass < AIM_PASSES; pass++) {
        solveLegAngles(segments, unposed, paw.chain, goal, angles);
        if (pass === AIM_PASSES - 1) break;
        const toe = computeChain(unposed, paw.chain, angles);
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
    return computePose(segments, { ...body, ...angles }, position, orientation);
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
    update(dt: number, input: { x: number; z: number }): void {
      const isMoving = move(dt, input);
      isStanding = !step(dt, isMoving);
      carry(dt);
    },
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      for (const point of [position, ...paws.flatMap((p) => [p.point, p.from, p.to])]) {
        point.x -= x;
        point.z -= z;
      }
    },
  };
}
