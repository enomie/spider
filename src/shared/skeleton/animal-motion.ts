/**
 * How an animal with a skeleton moves: everything the movement needs to know about it besides the skeleton. Its
 * segments go by the shared vertebrate names (pelvis, lowerBack, chest, neck, skull, tail, and those of the legs).
 */
import type { GaitDefinition } from '../creature-definition';
import type { SegmentDefinition } from './skeleton-definition';

export type PawName = 'frontLeft' | 'frontRight' | 'hindLeft' | 'hindRight';

export interface WalkSettings {
  gait: GaitDefinition;
  /** meters per second, and per second squared */
  speed: number;
  acceleration: number;
  /** degrees the digits close around what it climbs */
  grip: { tips: number; thumb: number };
}

export interface GaitSettings {
  swingFraction: number;
  stepHeight: number;
  /** longest way over a planted paw in this gait, where it is not the mover's */
  maxStride?: number;
  /** what the hind legs do apart from the forelegs: `reach` times as far ahead, `stepHeight` high */
  hind?: { reach: number; stepHeight: number };
}

export interface RunSettings {
  speed: number;
  acceleration: number;
  /** speeds over which walk turns into trot and trot into gallop, meters per second */
  toTrot: readonly [number, number];
  toGallop: readonly [number, number];
  /** fastest change from one gait to the next, gaits per second */
  shift: number;
  bounce: { trot: number; trotAt: number; gallop: number; gallopAt: number };
  flex: { lowerBack: number; chest: number; pelvis: number };
}

/** how the back, neck and tail move; see the values of an animal for what each one is */
export interface BackSettings {
  hips: { rise: number; roll: number; turn: number };
  shoulders: { bend: number; roll: number; turn: number };
  arch: number;
  curve: { back: number; neck: number; skull: number; tail: number };
  tail: { sway: number; lag: number; follow: number; followSegments: number };
  counter: { swing: number; brake: number; most: number; ease: number };
  idle: { sway: number; period: number; twitch: number; every: number; lasts: number; flicks: number };
  turnCalm: number;
  ease: number;
}

export interface MoverSettings {
  /** meters per second from which its footsteps are planned ahead; without it each paw looks as it lifts */
  planFrom?: number;
  /** it takes holds to climb: before a face or a high edge its paws look for themselves, not by the plan */
  isClimbingByHolds?: boolean;
  stance: number;
  /** elbows and knees out to the sides and up, as a lizard's, not back and ahead under the body */
  isSprawled?: boolean;
  squat: number;
  /** climbing: height of the hip and shoulder joints over the surface, and how far elbows and knees turn out, 0..1 */
  climbClearance: number;
  /** share of its carrying height it keeps before and on a face: short forelimbs need the body close to it; 1 without */
  climbStance?: number;
  climbSprawl: number;
  turnRate: number;
  rounding: number;
  stepOver: number;
  spineBend: number;
  /**
   * How much further out each fore and hind paw is set in a tight curve, meters; the share of it at a standstill, and
   * the speed from which it is all of it, meters per second.
   */
  turnSpread: { front: number; rear: number; still: number; fullSpeed: number };
  embrace: { ahead: number; width: number };
  climb: { time: number; boundTime: number };
  climbSpeed: number;
  climbSprintSpeed: number;
  jumpSpeed: number;
  sprintJumpSpeed: number;
  maxStride: number;
  fallAfter: number;
  /** speed of an impact after a fall that makes it go limp, meters per second; none: it never does */
  limpSpeed?: number;
}

export interface SpineSettings {
  turnRate: number;
  relax: number;
  margin: Partial<Record<SegmentDefinition['part'], number>>;
  spring?: Partial<Record<SegmentDefinition['part'], SpringSettings>>;
}

export interface SpringSettings {
  root: number;
  tip: number;
  damping: number;
  droop: number;
  most: number;
}

export interface JumpSettings {
  chargeTime: number;
  crouchDepth: number;
  tailLift: number;
  crouchBend: number;
  reachTime: number;
  secondPawTime: number;
  absorbTime: number;
}

/** what one does that only stands; `breath.arms` and `weight` are for one on two legs */
export interface IdleSettings {
  breath: { period: number; chest: number; arms: number };
  weight: { first: number; every: readonly [number, number]; sway: number; roll: number; rate: number };
  /** `turn` and `nod` are also the most the head follows a point; the eyes lead it by at most `eyes` */
  look: { first: number; every: readonly [number, number]; turn: number; nod: number; eyes: number; eyeRate: number; headRate: number };
}

export interface DuckSettings {
  /** share of the path height the body goes down, and degrees the neck goes down */
  depth: number;
  neck: number;
  /** share of the walking speed and of the longest stride */
  speed: number;
  stride: number;
  /** how fast it goes down and up, per second */
  rate: number;
}

export interface AnimalMotion {
  /** how steeply the trunk stands reared up on the hind legs, degrees */
  rearsTo: number;
  /**
   * How it carries itself reared up: where trunk, neck, head, arms and hands point, degrees from straight ahead, up
   * positive; `fingers`, `fingersMiddle` and `fingerTips` for the finger bones from the root out, curled a little so a
   * hanging hand is loose; `metatarsus` for how the foot stands under the ankle, `handRoll` for the degrees a hand turns about the arm's length
   * (the left one by this, the right one mirrored), so that the thumbs point ahead. What is not named stays as on all fours.
   */
  posture?: Readonly<Record<string, number>>;
  /**
   * How it goes on two legs, where that differs from a bent kneed shuffle: how far its legs stretch standing, share of
   * the straight leg, its pace and running pace, meters per second, and the longest way over a planted foot, meters.
   */
  twoLegs?: {
    stands: number; speed: number; run: number; stride: number;
    /** running: share of each leg's cycle in the air (over half, so there is flight) and the way over a planted foot,
     * and how high the foot comes up behind, meters */
    runSwing: number; runStride: number; runLift: number;
  };
  duck: DuckSettings;
  idle: IdleSettings;
  walk: WalkSettings;
  /** walk, trot and gallop */
  gaits: readonly [GaitSettings, GaitSettings, GaitSettings];
  run: RunSettings;
  /** when each paw lifts trotting and galloping; without them it keeps the order of its walk */
  footfalls?: readonly [readonly number[], readonly number[]];
  back: BackSettings;
  mover: MoverSettings;
  jump: JumpSettings;
  spine: SpineSettings;
}

/** what the footwork needs to know of how an animal moves */
export type FootworkSettings = Pick<MoverSettings, 'climb' | 'climbClearance' | 'embrace' | 'turnSpread'> & {
  /** how far the digits reach ahead of the toe joint, where footholds are to leave room for them */
  toeReach?: number;
};
