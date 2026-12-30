/** The movement of each skeleton animal, and the segments it is drawn with. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import type { Vector3 } from 'three';
import { createGecko } from '../core/skeleton/gecko-walker';
import { createLocomotion } from '../core/skeleton/locomotion';
import { buildSkeleton, resize, type Proportions, type Segment } from '../core/skeleton/skeleton';
import { createUpright } from '../core/skeleton/upright';
import { createUprightOrFours } from '../core/skeleton/upright-or-fours';
import { createSurface } from '../core/surface';
import type { Walker } from '../core/skeleton/walker';
import { CHIMPANZEE } from '../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../shared/skeleton/chimpanzee-motion';
import { HUMANOID } from '../shared/skeleton/humanoid';
import { HUMANOID_ALL_FOURS_MOTION, HUMANOID_ON_ALL_FOURS } from '../shared/skeleton/humanoid-all-fours';
import { createTiger } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import type { AnimalName } from './animals';

export interface WalkerOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  proportions: Proportions;
  position: Vector3;
  heading: number;
}

/** what the debug view shows of one that has it */
export type DebugWalker = Pick<ReturnType<typeof createLocomotion>, 'setDebug' | 'physics'>;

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
  // the one human body: moved in the stance on all fours; drawn, simulated and bent at its joints as it is
  humanoidAllFours: ({ proportions, ...options }) => {
    const definition = resize(HUMANOID_ON_ALL_FOURS, proportions);
    const body = buildSkeleton(resize(HUMANOID, proportions));
    const walker = createLocomotion({ ...options, definition, animal: HUMANOID_ALL_FOURS_MOTION, segments: buildSkeleton(definition), anatomy: body });
    return { walker, segments: body, debug: walker };
  },
  gecko: ({ rapier, world, position, proportions, heading }) => {
    const walker = createGecko(rapier, world, position, proportions, heading);
    return { walker, segments: walker.segments };
  },
  // walks upright, and climbs slopes on all fours; drawn as one body
  humanoid: ({ proportions, rapier, world, position, heading }) => {
    const definition = resize(HUMANOID, proportions);
    const segments = buildSkeleton(definition);
    const walker = createUprightOrFours({
      surface: createSurface(rapier, world), position, heading,
      trunkOf(pose) {
        const at = (id: string) => pose[segments.findIndex((s) => s.id === id)]!;
        const line = at('chest').end.clone().sub(at('pelvis').start);
        return Math.asin(line.y / line.length());
      },
      upright: (at, facing) => createUpright({ rapier, world, definition, segments, position: at, heading: facing }),
      fours: (at, facing) => FACTORIES.humanoidAllFours({ rapier, world, proportions, position: at, heading: facing }).walker,
    });
    return { walker, segments };
  },
};

export const createWalker = (name: AnimalName, options: WalkerOptions): BuiltWalker => FACTORIES[name](options);
