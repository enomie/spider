/** A gecko that walks: its skeleton and motion, magnified for the movement. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import type { Vector3 } from 'three';
import { GECKO } from '../../shared/skeleton/gecko';
import { GECKO_MAGNIFIED, GECKO_MOTION } from '../../shared/skeleton/gecko-motion';
import type { Proportions } from './skeleton';
import { buildSkeleton, resize } from './skeleton';
import { createMagnified } from './magnified';

export function createGecko(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  position: Vector3,
  proportions: Proportions = { size: 1, legs: 1, trunk: 1 },
  heading = 0,
) {
  const definition = resize(GECKO, { ...proportions, size: proportions.size * GECKO_MAGNIFIED });
  const segments = buildSkeleton(definition);
  // drawn with the same segments, as large as the gecko really is
  const drawn = buildSkeleton(resize(GECKO, proportions));
  return createMagnified({ rapier, world, definition, animal: GECKO_MOTION, segments, position, heading }, 1 / GECKO_MAGNIFIED, drawn);
}
