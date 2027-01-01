/** What the demo can put on the stage: a creature of the kit or a skeleton animal, both driven the same way. */
import type { BackpackName } from '../shared/backpack';
import type { SlotName } from '../shared/holdable';
import type { CarryPhase } from '../core/skeleton/carry';
import type { Crate } from '../shared/crate';
import type { HoldableName } from './holdables';
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import type { Camera, Scene, Vector3 } from 'three';
import type { Creature, MoveInput } from '../core';
import type { Capsule } from '../plants/core';
import type { CreatureVisual } from '../render/creature/creature-visual';
import type { Aim } from './aim';


/** one with hands for a crate: where it stands, and what it does with one */
export interface Carrier {
  readonly position: Vector3;
  readonly heading: number;
  readonly phase: CarryPhase;
  lift(crate: Crate): void;
  putDown(): void;
}
export interface ActorContext {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  scene: Scene;
  groundAt: (x: number, z: number) => number;
}

/** where one stands, for the next one to start there */
export interface Place {
  position: Vector3;
  heading: number;
}

export interface Actor {
  place(): Place;
  /** the middle of it: the world is built around this point */
  readonly center: Vector3;
  /** what the camera follows, and the height it must stay above */
  focus(camera: Camera): { point: Vector3; floor?: number };
  /** where the camera stands, seen from what it looks at, when this one is picked */
  readonly view: Vector3;
  /** one frame of the game; `pointer` is the surface under the mouse, `isCharging` the held jump key */
  update(dt: number, input: MoveInput, pointer: Aim | null, camera: Camera, isCharging: boolean): void;
  /** moves the drawing to where it is now; also while paused */
  draw(camera: Camera): void;
  /** whether it is flying, when the jump key only climbs */
  readonly isFlying: boolean;
  /** jumps with the power built up, at the pointer if there is one */
  release(pointer: Aim | null): void;
  cancelCharge(): void;
  /** the spot the jump would be aimed at, and whether it gets there; none while it cannot jump */
  aim(pointer: Aim | null): { at: Aim; isReachable: boolean } | null;
  /** size of the aim ring against the usual one */
  readonly markerScale: number;
  /** whether it is in control of itself: not limp and not getting up */
  readonly isUp: boolean;
  /** going limp, and getting up again where it lies */
  toggleLimp(): void;
  /** for trying out turning over: puts it on its back, limp */
  layOnBack?(): void;
  /** where its eyes are, looking along `way`: what the first person camera sees from */
  eye(out: Vector3, way: Vector3): Vector3;
  /** holds a weapon toward `target`, its sights up to the eye if aiming, or puts it away with null; only one with hands for it */
  hold?(aim: { weapon: HoldableName; target: Vector3; shots: number; isReloading: boolean } | null, isAiming: boolean): void;
  /** of the weapon in its hands: where a shot starts, what its sights point along, and the magazines put in; else null */
  readonly barrel?: { muzzle: Vector3; sight: Vector3; way: Vector3; reloads: number } | null;
  /** the eye that looks along the sights of what it aims with, and the share of the view left; null unless aiming */
  readonly sights?: { eye: Vector3; zoom: number } | null;
  /** gone limp or getting up: its ragdoll runs the world */
  readonly isLimp?: boolean;
  /** weapons lying on the ground, for one with hands */
  lyingWeapons?(): readonly { name: HoldableName | 'backpack'; position: Vector3 }[];
  /** something it let fall may still move */
  readonly hasAwakeLoose?: boolean;
  /** puts on another backpack */
  wear?(name: BackpackName): void;
  /** takes the backpack into the hand, or back onto the back */
  toggleBackpack?(): void;
  /** how many spare magazines of each weapon are on its belt */
  showSpares?(counts: Readonly<Partial<Record<HoldableName, number>>>): void;
  /** lets fall what is in the hands */
  dropHeld?(): void;
  /** the weapon kept in `slot`, if one is */
  weaponIn?(slot: SlotName): HoldableName | undefined;
  /** stoops and takes up a lying weapon it stands at */
  pickUp?(name: HoldableName | 'backpack'): void;
  /** picks up and puts down crates; null while it cannot, none without hands for it */
  readonly carrier?: Carrier | null;
  /** ducks or stands up, if it can */
  toggleDuck?(): void;
  /** whether it may go upright, if it can go either way */
  setUpright?(isAllowed: boolean): void;
  readonly canGoUpright?: boolean;
  /** goes upright or back onto all fours; false if it cannot right now */
  toggleUpright?(): boolean;
  letGo(): void;
  readonly hasDebug: boolean;
  setDebug(isOn: boolean): void;
  /** shows or takes off the fur; none for one that cannot go without */
  setFur?(isOn: boolean): void;
  /** whether most of what it holds on to is this wood, so that it goes down with it */
  holds(wood: readonly Capsule[]): boolean;
  /** for scaling what happens around it, meters */
  readonly height: number;
  /** legs that can be shot off; none for one without */
  readonly target: { creature: Creature; visual: CreatureVisual } | null;
  /** the floating origin moved by (x, z) */
  shift(x: number, z: number): void;
  dispose(): void;
}
