/**
 * The chimpanzee (Pan troglodytes), standing on all fours on its knuckles. All lengths, thicknesses, masses and joint
 * ranges are estimates, to be tuned by eye.
 */
import { createDigit } from './digits';
import type { SegmentDefinition, SkeletonDefinition } from './skeleton-definition';

const NECK_SEGMENTS = 2;

const neck: SegmentDefinition[] = Array.from({ length: NECK_SEGMENTS }, (_, i) => ({
  name: `neck${i + 1}`,
  parent: i ? `neck${i}` : 'chest',
  part: 'neck',
  at: 1,
  offset: [0, 0, 0],
  direction: 30,
  length: 0.045,
  thickness: [0.06, 0.055],
  mass: 0.8,
  joint: { kind: 'ball', bend: [-30, 30], twist: [-25, 25], side: [-30, 30] },
  isSeverable: true,
}));

/** four fingers side by side: from the knuckles they are walked on they curl back under the hand */
const fingers = [-0.033, -0.011, 0.011, 0.033].flatMap((across, i) =>
  createDigit({
    name: `frontDigit${i + 1}`, tipName: `frontTips${i + 1}`, parent: 'frontToes', at: 1,
    offset: [across, 0, 0], direction: -175,
    length: [0.038, 0.032], thickness: [0.014, 0.012, 0.01], mass: 0.05,
  }),
);

/** four toes side by side, flat ahead of the sole */
const toes = [-0.03, -0.01, 0.01, 0.03].flatMap((across, i) =>
  createDigit({
    name: `hindDigit${i + 1}`, tipName: `hindTips${i + 1}`, parent: 'hindToes', at: 1,
    offset: [across, -0.008, 0], direction: 0,
    length: [0.026, 0.022], thickness: [0.014, 0.012, 0.01], mass: 0.04,
  }),
);

export const CHIMPANZEE: SkeletonDefinition = {
  rootHeight: 0.55,
  segments: [
    {
      name: 'pelvis', part: 'trunk', at: 0, offset: [0, 0, 0], direction: 30,
      length: 0.14, thickness: [0.1, 0.12], mass: 8, isSeverable: false,
    },
    {
      name: 'lowerBack', parent: 'pelvis', part: 'trunk', at: 1, offset: [0, 0, 0], direction: 28,
      length: 0.11, thickness: [0.12, 0.14], mass: 7, isSeverable: false,
      joint: { kind: 'ball', bend: [-20, 30], twist: [-15, 15], side: [-20, 20] },
    },
    {
      // the broad chest of a climber
      name: 'chest', parent: 'lowerBack', part: 'trunk', at: 1, offset: [0, 0, 0], direction: 20,
      length: 0.24, thickness: [0.14, 0.1], mass: 11, isSeverable: false,
      joint: { kind: 'ball', bend: [-20, 30], twist: [-20, 20], side: [-20, 20] },
    },
    ...neck,
    {
      name: 'skull', parent: `neck${NECK_SEGMENTS}`, part: 'head', at: 1, offset: [0, 0.02, 0], direction: -8,
      length: 0.11, thickness: [0.088, 0.055], mass: 2.6, isSeverable: true,
      joint: { kind: 'ball', bend: [-45, 45], twist: [-40, 40], side: [-40, 40] },
    },
    {
      name: 'lowerJaw', parent: 'skull', part: 'head', at: 0.3, offset: [0, -0.056, 0], direction: -14,
      length: 0.085, thickness: [0.04, 0.032], mass: 0.4, isSeverable: true,
      joint: { kind: 'hinge', bend: [0, 40] },
    },
    {
      name: 'ear', parent: 'skull', part: 'head', isMirrored: true, at: 0.15, offset: [0.088, 0, 0],
      direction: 100, length: 0.035, thickness: [0.026, 0.03], mass: 0.03, isSeverable: true,
      joint: { kind: 'ball', bend: [-10, 10], twist: [-10, 10], side: [-10, 10] },
    },
    {
      name: 'eye', parent: 'skull', part: 'head', isMirrored: true, at: 0.7, offset: [0.032, 0.04, 0],
      direction: 0, length: 0.012, thickness: [0.015, 0.015], mass: 0.01, isSeverable: true,
      joint: { kind: 'ball', bend: [-25, 25], side: [-30, 30] },
    },
    {
      name: 'shoulderBlade', parent: 'chest', part: 'leg', isMirrored: true, at: 0.75, offset: [0.09, 0.02, 0],
      direction: -25, splay: 65, length: 0.07, thickness: [0.05, 0.055], mass: 0.6, isSeverable: true,
      joint: { kind: 'slide', bend: [-30, 30], slide: [-0.03, 0.03] },
    },
    {
      name: 'upperArm', parent: 'shoulderBlade', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -112, length: 0.29, thickness: [0.058, 0.042], mass: 2.2, isSeverable: true,
      joint: { kind: 'ball', bend: [-120, 90], twist: [-60, 60], side: [-90, 90],
        living: { bend: [-120, 165], twist: [-180, 180], side: [-145, 90] } },
    },
    {
      name: 'forearm', parent: 'upperArm', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -68, length: 0.28, thickness: [0.045, 0.028], mass: 1.5, isSeverable: true,
      joint: { kind: 'hinge', bend: [-120, 40],
        living: { bend: [-180, 40] } },
    },
    {
      name: 'metacarpus', parent: 'forearm', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -80, length: 0.11, thickness: [0.032, 0.028], mass: 0.4, isSeverable: true,
      joint: { kind: 'hinge', bend: [-40, 90] },
    },
    // the knuckles: what it walks on
    {
      name: 'frontToes', parent: 'metacarpus', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0], direction: 0,
      length: 0.04, thickness: [0.028, 0.024], mass: 0.1, isSeverable: true,
      joint: { kind: 'hinge', bend: [-70, 70] },
    },
    ...fingers,
    ...createDigit({
      name: 'thumb', tipName: 'thumbTip', parent: 'metacarpus', at: 0.35, offset: [-0.035, 0, 0.015], direction: -60,
      splay: -20, length: [0.03, 0.025], thickness: [0.016, 0.013, 0.01], mass: 0.05,
    }),
    {
      name: 'thigh', parent: 'pelvis', part: 'leg', isMirrored: true, at: 0.15, offset: [0.1, 0, 0],
      direction: -55, length: 0.28, thickness: [0.085, 0.05], mass: 4, isSeverable: true,
      joint: { kind: 'ball', bend: [-90, 90], twist: [-40, 40], side: [-60, 60],
        living: { bend: [-90, 120], twist: [-120, 100], side: [-145, 60] } },
    },
    {
      name: 'shank', parent: 'thigh', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -115, length: 0.24, thickness: [0.05, 0.032], mass: 1.8, isSeverable: true,
      joint: { kind: 'hinge', bend: [-40, 120],
        living: { bend: [-105, 145] } },
    },
    {
      // the sole, the heel down
      name: 'metatarsus', parent: 'shank', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -12, length: 0.12, thickness: [0.035, 0.028], mass: 0.6, isSeverable: true,
      joint: { kind: 'hinge', bend: [-60, 60] },
    },
    {
      name: 'hindToes', parent: 'metatarsus', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0], direction: 0,
      length: 0.035, thickness: [0.025, 0.022], mass: 0.1, isSeverable: true,
      joint: { kind: 'hinge', bend: [-70, 70] },
    },
    ...toes,
    // the big toe stands off like a thumb
    ...createDigit({
      name: 'hindThumb', tipName: 'hindThumbTip', parent: 'metatarsus', at: 0.45, offset: [-0.04, -0.008, 0.01],
      direction: -5, splay: -45, length: [0.045, 0.035], thickness: [0.02, 0.016, 0.013], mass: 0.08,
    }),
  ],
};
