/**
 * How an animal with a skeleton moves: everything the movement needs to know about it besides the skeleton. Its
 * segments go by the shared vertebrate names (pelvis, lowerBack, chest, neck, skull, tail, and those of the legs).
 */
import type { GaitDefinition } from '../creature-definition';
import type { SegmentDefinition } from './skeleton-definition';

export type PawName = 'frontLeft' | 'frontRight' | 'hindLeft' | 'hindRight';
type Phases = Readonly<Record<PawName, number>>;

export interface WalkSettings {
  gait: GaitDefinition;
  /** share of the cycle at which each paw lifts */
  phases: Phases;
  /** meters per second, and per second squared */
  speed: number;
  acceleration: number;
  /** degrees the digits close around what it climbs */
  grip: { tips: number; thumb: number };
}

export interface GaitSettings {
  phases: Phases;
  swingFraction: number;
  stepHeight: number;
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
  /** walking on an open floor, a paw stays down while a neighbor is in the air */
  isWaitingForNeighbors?: boolean;
  stance: number;
  /** elbows and knees out to the sides and up, as a lizard's, not back and ahead under the body */
  isSprawled?: boolean;
  squat: number;
  /** climbing: height of the hip and shoulder joints over the surface, and how far elbows and knees turn out, 0..1 */
  climbClearance: number;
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
  climb: { time: number; boundTime: number; slack: number };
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
  pushTime: number;
  rearUp: number;
  drive: number;
  landPitch: number;
  reachTime: number;
  secondPawTime: number;
  hindTime: number;
  absorbTime: number;
}

/** what one does that only stands; `breath.arms` and `weight` are for one on two legs */
export interface IdleSettings {
  breath: { period: number; chest: number; arms: number };
  weight: { first: number; every: readonly [number, number]; sway: number; roll: number; rate: number };
  /** `turn` and `nod` are also the most the head follows a point; the eyes lead it by at most `eyes` */
  look: { first: number; every: readonly [number, number]; turn: number; nod: number; eyes: number; eyeRate: number; headRate: number };
}

export interface AnimalMotion {
  idle: IdleSettings;
  walk: WalkSettings;
  /** walk, trot and gallop */
  gaits: readonly [GaitSettings, GaitSettings, GaitSettings];
  run: RunSettings;
  back: BackSettings;
  mover: MoverSettings;
  jump: JumpSettings;
  spine: SpineSettings;
}

/** what the footwork needs to know of how an animal moves */
export type FootworkSettings = Pick<MoverSettings, 'climb' | 'climbClearance' | 'embrace' | 'turnSpread' | 'isWaitingForNeighbors'>;
