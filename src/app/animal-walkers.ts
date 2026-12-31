/** The movement of each skeleton animal, and the segments it is drawn with. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import type { Vector3 } from 'three';
import { createGecko } from '../core/skeleton/gecko-walker';
import { createLocomotion } from '../core/skeleton/locomotion';
import { buildSkeleton, resize, type Proportions } from '../core/skeleton/skeleton';
import type { Walker } from '../core/skeleton/walker';
import { CHIMPANZEE } from '../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../shared/skeleton/chimpanzee-motion';
import { HUMANOID } from '../shared/skeleton/humanoid';
import { HUMANOID_ALL_FOURS_MOTION, HUMANOID_ON_ALL_FOURS } from '../shared/skeleton/humanoid-all-fours';
import { createTiger } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import type { AnimalName } from './animals';
import { RADIANS } from '../core/math';
import type { Segment } from '../shared/skeleton/segment-types';

export interface WalkerOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  proportions: Proportions;
  position: Vector3;
  heading: number;
  /** of one that would go upright from the start: it starts on all fours instead */
  isOnAllFours?: boolean;
}

/** what the debug view shows of one that has it */
type DebugWalker = Pick<ReturnType<typeof createLocomotion>, 'setDebug' | 'physics'>;

export interface BuiltWalker {
  walker: Walker;
  segments: readonly Segment[];
  debug?: DebugWalker;
}

type Factory = (options: WalkerOptions) => BuiltWalker;

const onFourPaws = (definitionOf: (proportions: Proportions) => typeof CHIMPANZEE, animal: typeof TIGER_MOTION): Factory =>
  ({ proportions, ...options }) => {
    const definition = resize(definitionOf(proportions), proportions);
    const segments = buildSkeleton(definition);
    const walker = createLocomotion({ ...options, definition, animal, segments });
    return { walker, segments, debug: walker };
  };

const FACTORIES: Record<AnimalName, Factory> = {
  tiger: onFourPaws((proportions) => createTiger(proportions.neckSegments), TIGER_MOTION),
  chimpanzee: onFourPaws(() => CHIMPANZEE, CHIMPANZEE_MOTION),
  gecko: ({ rapier, world, position, proportions, heading }) => {
    const walker = createGecko(rapier, world, position, proportions, heading);
    return { walker, segments: walker.segments };
  },
  // the one human body: moved in the stance on all fours; drawn, simulated and bent at its joints as it is. It goes
  // upright unless told not to
  humanoid: ({ proportions, isOnAllFours, ...options }) => {
    const definition = resize(HUMANOID_ON_ALL_FOURS, proportions);
    const body = buildSkeleton(resize(HUMANOID, proportions));
    const walker = createLocomotion({ ...options, definition, animal: HUMANOID_ALL_FOURS_MOTION, segments: buildSkeleton(definition), anatomy: body });
    if (!isOnAllFours) walker.startUpright(HUMANOID_ALL_FOURS_MOTION.rearsTo * RADIANS);
    return { walker, segments: body, debug: walker };
  },
};

export const createWalker = (name: AnimalName, options: WalkerOptions): BuiltWalker => FACTORIES[name](options);
