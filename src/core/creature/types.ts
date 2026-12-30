import type { LimbBody } from '../limb';
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import type { Quaternion, Vector3 } from 'three';
import type { CreatureDefinition } from '../../shared/creature-definition';
import type { MoveInput } from '../move-input';
import type { BodySense, Impact, Obstruction } from '../perception';
import type { LegHit, SeveredPiece } from '../severing';
import type { GroundFilter, Ray } from '../surface';

export interface LegPose {
  bodyNode: number;
  /** a front limb (arm) or a hind limb, see `core/limb.ts` */
  isFront: boolean;
  /** world positions from mount to foot */
  points: Vector3[];
  /** segments still on the leg; points beyond them have no meaning */
  segmentCount: number;
  /** where the foot is meant to be; the last point follows it as far as the joint ranges allow */
  foot: Vector3;
  isSwinging: boolean;
}

export interface CreaturePose {
  /** body space to world: +z forward, +y away from the surface */
  orientation: Quaternion;
  bodyNodes: Vector3[];
  bodyOrientations: Quaternion[];
  legs: LegPose[];
  /** world positions from mount to tip */
  appendages: { points: Vector3[] }[];
  /** as in `wings.ts`, in world positions */
  wings: { points: Vector3[]; samples: Vector3[][]; blur: number }[];
  wingCases: { position: Vector3; orientation: Quaternion }[];
}

/** What the creature sensed in the last tick. Read only. */
export interface CreaturePerception {
  /** one per leg, in the order of `pose.legs` */
  feet: { isTouching: boolean; point: Vector3; normal: Vector3; foothold: Vector3 }[];
  body: BodySense;
  /** first obstruction along the movement; null while standing, airborne or with a clear way */
  ahead: Obstruction | null;
  /** only while airborne */
  impact: Impact | null;
  /** rays of the last tick; empty unless the debug view is on */
  rays: Ray[];
}

export interface Creature {
  readonly definition: CreatureDefinition;
  /** interpolated between ticks, for drawing */
  readonly pose: CreaturePose;
  /** the one body description as it is now, see `limb.ts`; built anew on every read */
  readonly body: LimbBody;
  /** whether it has hit something hard enough to go limp since last asked, see `creature-ragdoll.ts` */
  takeImpact(): boolean;
  update(dt: number, input?: MoveInput): void;
  readonly mode: CreatureMode;
  readonly perception: CreaturePerception;
  /** collects the rays of each tick in `perception.rays` */
  setDebug(isOn: boolean): void;
  /** whether a jump onto this surface point is possible from here */
  /** uses the charged power while charging, else full power */
  canJump(point: Vector3, normal: Vector3): boolean;
  /** jumps onto a surface point, or flies there and lands; false if it cannot be reached or the creature is falling */
  jump(point: Vector3, normal: Vector3, power?: number): boolean;
  /** lets go of the surface, or stops flying, and falls */
  letGo(): void;
  /** starts or continues charging a jump; a standing creature turns toward `toward`, a walking one walks on */
  charge(toward?: Vector3): void;
  /** jumps with the charged power (a winged creature charged through its flight preparation has flown off before): onto the target if the power suffices, else as far as it carries toward it */
  release(target?: { point: Vector3; normal: Vector3 } | null): void;
  cancelCharge(): void;
  /** ducks, or stands up again */
  toggleDuck(): void;
  /** heights over the ground between which it gets under things only ducked */
  readonly headroom: { low: number; high: number };
  /** turns a standing creature, or its eye stalks, toward a world point; null looks ahead */
  look(toward: Vector3 | null): void;
  /** too few legs to stand on: it lies and can neither walk nor jump */
  readonly isDowned: boolean;
  /** 0..1 while charging, otherwise 0 */
  readonly power: number;
  /** 0..1 flight preparation of a winged creature that is charged past full power, otherwise falling back to 0 */
  readonly preparation: number;
  /** the first leg segment a shot meets; `margin` widens the legs */
  hit(origin: Vector3, direction: Vector3, margin?: number): LegHit | null;
  /** cuts a leg off from this segment outward; null if nothing is left there */
  sever(leg: number, segment: number): SeveredPiece | null;
  /** gives every leg its segments back */
  heal(): void;
  /** goes on from a pose it stands in: the body where it is, the feet where they are */
  takeOver(from: CreaturePose): void;
  /** the world moved its origin by (x, z): every position moves by the opposite */
  shift(x: number, z: number): void;
}

export type CreatureMode = 'attached' | 'airborne' | 'flying';

export interface CreatureOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: CreatureDefinition;
  position?: Vector3;
  heading?: number;
  /** left out = every collider is ground */
  isGround?: GroundFilter;
}
