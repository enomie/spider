/**
 * The one IK core. A chain of turning axes within their ranges is solved by cyclic coordinate descent: walking legs of
 * creatures (`leg-solver.ts`), the muscles of every ragdoll (`reach.ts`) and the living legs and arms of skeletons
 * (`solveLimb`) hand it their joints. A living limb starts from the bend its pole asks for, worked out directly.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { WORLD_UP, wrapAngle } from './math';
import { measureTurn } from './ragdoll';

interface IkChain {
  /** one per turning axis, in the units of the caller; written to */
  angles: number[];
  ranges: readonly (readonly [min: number, max: number])[];
  /** axes as they are turned in a round, from the end of the chain up */
  order: readonly number[];
  /** lays the chain by its angles and returns where its end is */
  place(): Vector3;
  /** the point an axis turns about and its unit direction in the chain as last placed, and angle units per radian */
  hinge(index: number): { pivot: Vector3; axis: Vector3; perRadian: number };
}

interface IkOptions {
  rounds: number;
  /** most one axis turns in a round, in the units of the angles */
  step?: number;
  /** close enough to stop */
  tolerance?: number;
}

/** rounds and most turn per round for what of a living limb is out of range */
const LIMB_ROUNDS = 6;
const LIMB_STEP = 0.3;
/** share of its length over which a limb eases into being stretched */
const SOFT = 0.03;

const from = new Vector3();
const to = new Vector3();
const cross = new Vector3();

export function solveChain(chain: IkChain, target: Vector3, { rounds, step = Infinity, tolerance = 0 }: IkOptions): void {
  const { angles, ranges, order } = chain;
  let end = chain.place();
  for (let round = 0; round < rounds && end.distanceTo(target) > tolerance; round++) {
    for (const i of order) {
      const [min, max] = ranges[i]!;
      if (max - min < 1e-6) continue;
      const { pivot, axis, perRadian } = chain.hinge(i);
      from.subVectors(end, pivot).projectOnPlane(axis);
      to.subVectors(target, pivot).projectOnPlane(axis);
      const turn = Math.atan2(cross.crossVectors(from, to).dot(axis), from.dot(to)) * perRadian;
      angles[i] = MathUtils.clamp(angles[i]! + MathUtils.clamp(turn, -step, step), min, max);
      end = chain.place();
    }
  }
}

type Range = readonly [min: number, max: number];

/** one of the two bones of a limb: its joint as the ragdoll has it */
export interface Bone {
  /** how it lies against the bone or segment above with all angles zero */
  frame: Quaternion;
  /** radians of bend, twist and side */
  ranges: readonly [bend: Range, twist: Range, side: Range];
  length: number;
}

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

/** radians an angle may be beyond its range by rounding alone: a joint that does not turn comes out as next to zero */
const ROUNDING = 1e-9;

/** how far an angle is outside its range */
const outside = (angle: number, [min, max]: Range): number => {
  const by = Math.max(min - angle, angle - max);
  return by > ROUNDING ? by : 0;
};

/** a turn of bend, twist and side away from a rest frame, as `measureTurn` in `ragdoll.ts` reads it */
const toTurn = ([bend, twist, side]: readonly number[]): Quaternion => {
  const swing = Math.hypot(bend!, side!);
  const turn = swing > 1e-9 ? new Quaternion().setFromAxisAngle(new Vector3(bend! / swing, 0, side! / swing), swing) : new Quaternion();
  return turn.multiply(new Quaternion().setFromAxisAngle(WORLD_UP, twist!));
};

/** bend and side that swing a bone, lying along y, to `direction` */
const swingTo = ({ x, y, z }: Vector3): [bend: number, side: number] => {
  const axis = Math.hypot(x, z);
  const angle = Math.acos(MathUtils.clamp(y, -1, 1));
  return axis > 1e-9 ? [(angle * z) / axis, (-angle * x) / axis] : [0, 0];
};

/**
 * The joint angles that lay the bones of a limb along `first` and `second`, hanging on `parent`. The upper one twists
 * so that the hinge of the lower one can take it there; where the hinge cannot, as with bones that lie splayed against
 * each other at rest, the lower one also turns sideways. Of the two ways, the one that stays best in range; `excess`
 * is how far the worst angle is out, radians.
 */
export const limbAngles = (parent: Quaternion, upper: Bone, lower: Bone, first: Vector3, second: Vector3) =>
  limbWays(parent, upper, lower, first, second)[0]!;

/** both ways to lay the bones so, the one best in range first */
function limbWays(parent: Quaternion, upper: Bone, lower: Bone, first: Vector3, second: Vector3) {
  const back = parent.clone().multiply(upper.frame).invert();
  const along = first.clone().normalize().applyQuaternion(back);
  const [bend, side] = swingTo(along);
  /** the second bone, as the upper one sees it before it twists */
  const next = second.clone().normalize().applyQuaternion(back).applyQuaternion(toTurn([bend, 0, side]).invert());
  const hinge = X.clone().applyQuaternion(lower.frame);
  const a = next.x * hinge.x + next.z * hinge.z;
  const b = next.x * hinge.z - next.z * hinge.x;
  const size = Math.hypot(a, b);
  let twists = [0];
  if (size > 1e-6) {
    const middle = Math.atan2(b, a);
    const spread = Math.acos(MathUtils.clamp((-next.y * hinge.y) / size, -1, 1));
    twists = [wrapAngle(middle + spread), wrapAngle(middle - spread)];
  }
  const ways = twists.map((twist) => {
    const local = next.clone().applyAxisAngle(WORLD_UP, -twist).applyQuaternion(lower.frame.clone().invert());
    const [turn, aside] = swingTo(local);
    const excess = Math.max(
      outside(bend, upper.ranges[0]), outside(twist, upper.ranges[1]), outside(side, upper.ranges[2]),
      outside(turn, lower.ranges[0]), outside(aside, lower.ranges[2]),
    );
    return { upper: [bend, twist, side], lower: [turn, aside], excess };
  });
  return ways.sort((one, other) => one.excess - other.excess || Math.abs(one.upper[1]!) - Math.abs(other.upper[1]!));
}

/** the middle joint of two bones reaching `target` from `root` without joint ranges, on the side `pole` points to */
export function bendToPole(root: Vector3, target: Vector3, pole: Vector3, first: number, second: number, softShare: number): [Vector3, Vector3] {
  const way = target.clone().sub(root);
  // soft near full stretch: there the middle joint would snap in and out at the smallest change of the distance
  const soft = (first + second) * softShare;
  const from = first + second - soft;
  const wanted = way.length();
  const eased = soft > 0 && wanted > from ? from + soft * (1 - Math.exp((from - wanted) / soft)) : wanted;
  const distance = Math.max(eased, Math.abs(first - second) + 1e-3);
  way.normalize();
  const out = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
  const along = (first ** 2 - second ** 2 + distance ** 2) / (2 * distance);
  const middle = root.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, first ** 2 - along ** 2)));
  return [middle, root.clone().addScaledVector(way, distance)];
}

/**
 * The middle joint and the end of a living limb of two bones from `root` toward `target`, the middle joint on the side
 * `pole` points to, every joint in its range. It starts from the bend the pole asks for; what of that is out of range,
 * the chain makes up as far as it can. A target taken from a bend the limb already has is met as it is (`isExact`):
 * the easing near full stretch is for targets that move.
 */
export function solveLimb(
  parent: Quaternion, upper: Bone, lower: Bone, root: Vector3, target: Vector3, pole: Vector3,
  isExact = false,
): [middle: Vector3, end: Vector3] {
  const [bent, reached] = bendToPole(root, target, pole, upper.length, lower.length, isExact ? 0 : SOFT);
  const seed = limbAngles(parent, upper, lower, bent.clone().sub(root), reached.clone().sub(bent));
  const ranges = [...upper.ranges, lower.ranges[0], lower.ranges[2]];
  const angles = [...seed.upper, ...seed.lower].map((angle, i) => MathUtils.clamp(angle, ...ranges[i]!));
  const frame = parent.clone().multiply(upper.frame);
  const middle = new Vector3();
  const end = new Vector3();
  let [first, second] = [new Quaternion(), new Quaternion()];
  const place = () => {
    first = frame.clone().multiply(toTurn(angles.slice(0, 3)));
    second = first.clone().multiply(lower.frame).multiply(toTurn([angles[3]!, 0, angles[4]!]));
    middle.set(0, upper.length, 0).applyQuaternion(first).add(root);
    return end.set(0, lower.length, 0).applyQuaternion(second).add(middle);
  };
  solveChain({
    angles,
    ranges,
    // the joint at the end first
    order: [3, 4, 0, 1, 2],
    place,
    hinge: (i) => ({
      pivot: i > 2 ? middle : root,
      axis: (i > 2 ? (i === 3 ? X : Z).clone().applyQuaternion(first.clone().multiply(lower.frame))
        : i === 1 ? WORLD_UP.clone().applyQuaternion(first)
          : (i === 0 ? X.clone() : Z.clone()).applyQuaternion(frame)),
      perRadian: 1,
    }),
  }, reached, { rounds: LIMB_ROUNDS, step: LIMB_STEP, tolerance: upper.length * 1e-3 });
  return [middle, end];
}

/** shoulder blade, upper arm, forearm and hand */
export type ArmBones = readonly [blade: Bone, upper: Bone, lower: Bone, hand: Bone];

type Angles = [bend: number, twist: number, side: number];

/** radians of every joint of an arm; the twist of the forearm is what turns the palm over */
export interface ArmAngles {
  blade: Angles;
  upper: Angles;
  lower: Angles;
  hand: Angles;
}

/** where a hand is to be, and how turned */
export interface HandFrame {
  wrist: Vector3;
  /** of the hand bone, which lies along its y */
  turn: Quaternion;
  /** the side of the elbow, as far as the joints allow it */
  pole: Vector3;
}

/** furthest a reaching arm stretches, share of its two bones; further out the blade swings along */
const ARM_REACH = 0.98;
/** steps of the elbow about the line from shoulder to wrist, to either side, and halvings of the one that fits */
const SWIVEL_STEPS = 12;
const HALVINGS = 8;

const along = (frame: Quaternion, length: number, from: Vector3): Vector3 =>
  new Vector3(0, length, 0).applyQuaternion(frame).add(from);

/** where the joints of an arm are and how its hand is turned, hanging on `parent` with its blade from `base` */
export function placeArm(parent: Quaternion, [blade, upper, lower, hand]: ArmBones, base: Vector3, angles: ArmAngles) {
  const bladeTurn = parent.clone().multiply(blade.frame).multiply(toTurn(angles.blade));
  const shoulder = along(bladeTurn, blade.length, base);
  const upperTurn = bladeTurn.clone().multiply(upper.frame).multiply(toTurn(angles.upper));
  const elbow = along(upperTurn, upper.length, shoulder);
  const lowerTurn = upperTurn.clone().multiply(lower.frame).multiply(toTurn(angles.lower));
  const wrist = along(lowerTurn, lower.length, elbow);
  const turn = lowerTurn.clone().multiply(hand.frame).multiply(toTurn(angles.hand));
  return { shoulder, elbow, wrist, bladeTurn, upperTurn, lowerTurn, turn };
}

/** the angles of a joint held to its ranges, and how far the worst was out */
function hold(angles: Angles, ranges: Bone['ranges']): { held: Angles; excess: number } {
  return {
    held: angles.map((angle, i) => MathUtils.clamp(angle, ...ranges[i]!)) as Angles,
    excess: Math.max(...angles.map((angle, i) => outside(angle, ranges[i]!))),
  };
}

/**
 * The twist of the forearm and the bend of the wrist that turn the hand `wanted`, seen from the forearm before it
 * twists. The hand has no twist of its own, so there is one answer.
 */
function turnWrist(hand: Bone, wanted: Quaternion): [twist: number, hand: Angles] {
  const back = hand.frame.clone().invert();
  const plain = back.clone().multiply(wanted);
  const turned = back.multiply(new Quaternion(0, 1, 0, 0)).multiply(wanted);
  const twist = wrapAngle(2 * Math.atan2(plain.y, turned.y));
  const local = hand.frame.clone().invert().multiply(new Quaternion().setFromAxisAngle(WORLD_UP, -twist)).multiply(wanted);
  return [twist, measureTurn(local)];
}

/** how far the joint at the end of the blade has to swing for the wrist to come within reach, in blade angles */
function swingBlade(parent: Quaternion, [blade, upper, lower]: ArmBones, base: Vector3, wrist: Vector3): { held: Angles; excess: number } {
  const frame = parent.clone().multiply(blade.frame);
  const rest = new Vector3(0, 1, 0).applyQuaternion(frame);
  const toward = new Quaternion().setFromUnitVectors(rest, wrist.clone().sub(base).normalize());
  const reach = (upper.length + lower.length) * ARM_REACH;
  const way = (share: number) => rest.clone().applyQuaternion(new Quaternion().slerp(toward, share));
  const isNear = (share: number) => way(share).multiplyScalar(blade.length).add(base).distanceTo(wrist) <= reach;
  let [short, enough] = [0, isNear(0) ? 0 : 1];
  for (let i = 0; i < HALVINGS && enough > short; i++) {
    const half = (short + enough) / 2;
    if (isNear(half)) enough = half;
    else short = half;
  }
  const [bend, side] = swingTo(way(enough).applyQuaternion(frame.clone().invert()));
  return hold([bend, 0, side], blade.ranges);
}

/**
 * The joint angles that lay the hand of an arm in `target`, every joint in its range. Where the wrist is out of reach,
 * the shoulder blade swings toward it; where the elbow on the side asked for takes a joint out of range, the elbow goes
 * round as little as that needs. `excess` is how far the worst joint would have to go beyond its range, radians: above
 * zero, the hand is not quite as wanted.
 */
export function solveArm(parent: Quaternion, bones: ArmBones, base: Vector3, target: HandFrame) {
  const [blade, upper, lower, hand] = bones;
  const swungBlade = swingBlade(parent, bones, base, target.wrist).held;
  const bladeTurn = parent.clone().multiply(blade.frame).multiply(toTurn(swungBlade));
  const shoulder = along(bladeTurn, blade.length, base);
  const line = target.wrist.clone().sub(shoulder).normalize();

  /** the arm with its elbow gone `swivel` round, laid the one of the two ways that stays best in range */
  const attempt = (swivel: number) => {
    const pole = target.pole.clone().applyAxisAngle(line, swivel);
    const [elbow, wrist] = bendToPole(shoulder, target.wrist, pole, upper.length, lower.length, 0);
    const ways = limbWays(bladeTurn, upper, lower, elbow.clone().sub(shoulder), wrist.clone().sub(elbow)).map((found) => {
      const up = hold(found.upper as Angles, upper.ranges);
      const [bend, side] = [found.lower[0]!, found.lower[1]!];
      const unturned = bladeTurn.clone().multiply(upper.frame).multiply(toTurn(found.upper))
        .multiply(lower.frame).multiply(toTurn([bend, 0, side]));
      const [twist, wristAngles] = turnWrist(hand, unturned.invert().multiply(target.turn));
      const low = hold([bend, twist, side], lower.ranges);
      const end = hold(wristAngles, hand.ranges);
      return {
        angles: { blade: swungBlade, upper: up.held, lower: low.held, hand: end.held } satisfies ArmAngles,
        excess: Math.max(up.excess, low.excess, end.excess),
      };
    });
    return ways.reduce((best, way) => (way.excess < best.excess ? way : best));
  };

  let best = attempt(0);
  let found = 0;
  const step = Math.PI / SWIVEL_STEPS;
  for (let i = 1; i <= SWIVEL_STEPS && best.excess > 0; i++) {
    for (const swivel of [i * step, -i * step]) {
      const next = attempt(swivel);
      if (next.excess < best.excess) [best, found] = [next, swivel];
      if (best.excess === 0) break;
    }
  }
  // back toward the side asked for, as far as the joints still allow
  if (found !== 0 && best.excess === 0) {
    let [bad, good] = [found - Math.sign(found) * step, found];
    for (let i = 0; i < HALVINGS; i++) {
      const half = (bad + good) / 2;
      const next = attempt(half);
      if (next.excess === 0) [good, best] = [half, next];
      else bad = half;
    }
  }
  return { swivel: found, ...best, ...placeArm(parent, bones, base, best.angles) };
}
