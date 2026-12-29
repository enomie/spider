/** What the posture of a limp creature is read from: its trunk, and where each leg ends and what that rests on. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { nodeThicknesses, type CreatureDefinition } from '../shared/creature-definition';
import type { CreaturePose } from './creature';
import type { LimbSense, PostureSense } from './posture';
import { createSurface } from './surface';

/** how far above the ground the end of a leg still rests on it, as a share of the stance height */
const REACH = 0.08;
/** collision membership of everything that is no ragdoll */
const WORLD = 0xffff;

export function createCreaturePostureSense(rapier: typeof RAPIER, world: RAPIER.World, definition: CreatureDefinition) {
  const surface = createSurface(rapier, world, definition.scale ?? 1, (collider) => collider.collisionGroups() >>> 16 === WORLD);
  const reach = definition.stanceHeight * REACH;
  return (pose: CreaturePose): PostureSense => {
    const orientation = pose.bodyOrientations[0]!;
    const up = new Vector3(0, 1, 0).applyQuaternion(orientation);
    const limbs: LimbSense[] = [];
    pose.legs.forEach((leg, i) => {
      // a leg that is gone has no role
      if (leg.segmentCount === 0) return;
      const end = leg.points[leg.segmentCount]!;
      const thickness = nodeThicknesses(definition.legs[Math.floor(i / 2)]!)[leg.segmentCount]!;
      const ground = surface.groundBelow(end, thickness + reach);
      const node = pose.bodyNodes[leg.bodyNode]!;
      const [width, height] = definition.body[leg.bodyNode]!.size;
      limbs.push({
        side: i % 2 === 0 ? 1 : -1,
        end,
        isTouching: ground !== null && end.y - ground < thickness + reach,
        isTrapped: Math.hypot(end.x - node.x, end.z - node.z) < width / 2 && end.y < node.y - height / 4,
      });
    });
    return { up, side: new Vector3(1, 0, 0).applyQuaternion(orientation), limbs };
  };
}
