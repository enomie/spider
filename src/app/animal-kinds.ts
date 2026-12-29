/** Everything that sets one skeleton animal apart on the stage, besides how it moves (`animal-walkers.ts`). */
import { Vector3 } from 'three';
import type { BodyNet } from '../core/skeleton/body-net';
import type { BindSkeleton } from '../core/skeleton/body-fit';
import { createQuadrupedRise } from '../core/skeleton/quadruped-rise';
import type { Segment, SegmentPose } from '../core/skeleton/skeleton';
import { findStand, type Stand } from '../core/skeleton/stand';
import { createUprightRise, findUprightStand } from '../core/skeleton/upright-rise';
import { createSkeletonVisual, TIGER_FLUSH_JOINTS } from '../render/skeleton/skeleton-visual';
import { ANIMAL_COATS, type AnimalCoat } from '../shared/skeleton/animal-coats';
import { HUMANOID_BIND } from '../shared/skeleton/body-bind';
import { GECKO_MAGNIFIED } from '../shared/skeleton/gecko-motion';
import { HUMANOID } from '../shared/skeleton/humanoid';
import type { AnimalName } from './animals';
import { loadChimpanzeeBody, loadGeckoBody, loadHumanoidBody, loadTigerBody } from './body-library';
import { loadPartChoice } from './part-variants';

export interface RiseOptions {
  segments: readonly Segment[];
  lying: readonly SegmentPose[];
  standing: readonly SegmentPose[];
  ground: number;
  scale: number;
}

export interface AnimalKind {
  /** its size against a big animal */
  scale: number;
  /** where the camera stands */
  view: Vector3;
  colors: Parameters<typeof createSkeletonVisual>[1];
  flushJoints: Parameters<typeof createSkeletonVisual>[2];
  /** its eyes come with its body, not with the skeleton */
  hasOwnEyes: boolean;
  /** fur and marking; left out = bare */
  coat?: AnimalCoat;
  /** joint angles and root height of the pose its body net is fitted to; an animal's hangs around the origin */
  bindAngles: typeof HUMANOID_BIND;
  bindHeight: (legs: number) => number;
  loadBody(target: BindSkeleton): BodyNet;
  findStand(segments: readonly Segment[], lying: readonly SegmentPose[]): Stand;
  createRise(options: RiseOptions): ReturnType<typeof createQuadrupedRise>;
}

/** from the side, a little ahead */
const VIEW = new Vector3(4.2, 0.85, 1.35);
const CLOSE_UP = new Vector3(0.42, 0.22, 0.2);

const ON_FOUR_PAWS = {
  scale: 1,
  view: VIEW,
  flushJoints: [],
  hasOwnEyes: false,
  bindAngles: {},
  bindHeight: () => 0,
  findStand,
  createRise: createQuadrupedRise,
} satisfies Partial<AnimalKind>;

/** dark hide, and nails instead of claws */
export const ANIMAL_KINDS: Record<AnimalName, AnimalKind> = {
  tiger: { ...ON_FOUR_PAWS, colors: undefined, flushJoints: TIGER_FLUSH_JOINTS, coat: ANIMAL_COATS.tiger, loadBody: loadTigerBody },
  gecko: { ...ON_FOUR_PAWS, scale: 1 / GECKO_MAGNIFIED, view: CLOSE_UP, colors: { bone: 0x6d8fa8, joint: 0x2f4456 }, loadBody: loadGeckoBody },
  chimpanzee: { ...ON_FOUR_PAWS, coat: ANIMAL_COATS.chimpanzee, colors: { bone: 0x7a6a60, joint: 0x3a2f2a, hasClaws: false, iris: 0x4a2c17 }, loadBody: loadChimpanzeeBody },
  humanoid: {
    scale: 1,
    view: VIEW,
    colors: { bone: 0xc8b8a6, joint: 0x5a4a40, hasClaws: false },
    flushJoints: [],
    hasOwnEyes: true,
    bindAngles: HUMANOID_BIND,
    bindHeight: (legs) => HUMANOID.rootHeight * legs,
    loadBody: (target) => loadHumanoidBody(target, loadPartChoice()),
    findStand: findUprightStand,
    createRise: createUprightRise,
  },
};
