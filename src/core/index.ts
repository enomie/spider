/** Public entry point of the kit: import only from here. */
export { createCreature, type Creature, type CreatureMode, type CreatureOptions, type CreaturePerception, type CreaturePose, type LegPose, TICK } from './creature';
export type { MoveInput } from './move-input';
export { createCreatureRagdoll, findCreatureStand, measureLegAngles, snapshotPose } from './creature-ragdoll';
export type { Impact, Obstruction, ObstructionKind } from './perception';
export type { Ray } from './surface';
export type { LegHit, SeveredPiece } from './severing';
export * from '../shared/creature-definition';
export { PRESETS, WOLF_SPIDER } from '../shared/presets';
