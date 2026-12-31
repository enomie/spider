/**
 * The humanoid, an adult standing upright, arms hanging with the palms back. All lengths, thicknesses, masses and joint
 * ranges are estimates, to be tuned by eye.
 */
import { createDigit } from './digits';
import { createSegmentChain } from './segment-chain';
import type { SkeletonDefinition } from './skeleton-definition';

const NECK_SEGMENTS = 2;

const neck = createSegmentChain('neck', NECK_SEGMENTS, 'chest', () => ({
  direction: 85,
  length: 0.05,
  thickness: [0.055, 0.05],
  mass: 0.7,
  joint: { kind: 'ball', bend: [-25, 30], twist: [-35, 35], side: [-25, 25] },
}));

/** four fingers side by side, hanging from the knuckles */
const fingers = [-0.027, -0.009, 0.009, 0.027].flatMap((across, i) =>
  createDigit({
    name: `frontDigit${i + 1}`, tipName: `frontTips${i + 1}`, parent: 'frontToes', at: 1,
    offset: [across, 0, 0], direction: -90,
    middle: { name: `frontMiddle${i + 1}`, length: 0.028 }, length: [0.038, 0.022], thickness: [0.011, 0.01, 0.008], mass: 0.03,
  }),
);

/** four toes side by side, flat ahead of the ball of the foot */
const toes = [-0.012, 0.006, 0.023, 0.039].flatMap((across, i) =>
  createDigit({
    name: `hindDigit${i + 1}`, tipName: `hindTips${i + 1}`, parent: 'hindToes', at: 1,
    offset: [across, -0.008, 0], direction: 0,
    length: [0.022, 0.018], thickness: [0.011, 0.01, 0.008], mass: 0.02,
  }),
);

export const HUMANOID: SkeletonDefinition = {
  rootHeight: 0.93,
  segments: [
    {
      name: 'pelvis', part: 'trunk', at: 0, offset: [0, 0, 0], direction: 90,
      length: 0.11, thickness: [0.11, 0.11], mass: 11, isSeverable: false,
    },
    {
      name: 'lowerBack', parent: 'pelvis', part: 'trunk', at: 1, offset: [0, 0, 0], direction: 92,
      length: 0.16, thickness: [0.105, 0.115], mass: 9, isSeverable: false,
      joint: { kind: 'ball', bend: [-20, 40], twist: [-15, 15], side: [-20, 20] },
    },
    {
      name: 'chest', parent: 'lowerBack', part: 'trunk', at: 1, offset: [0, 0, 0], direction: 90,
      length: 0.27, thickness: [0.13, 0.085], mass: 15, isSeverable: false,
      joint: { kind: 'ball', bend: [-15, 30], twist: [-30, 30], side: [-20, 20] },
    },
    ...neck,
    {
      name: 'skull', parent: `neck${NECK_SEGMENTS}`, part: 'head', at: 1, offset: [0, 0, 0.012], direction: 90,
      length: 0.11, thickness: [0.075, 0.09], mass: 4.5, isSeverable: true,
      joint: { kind: 'ball', bend: [-35, 35], twist: [-40, 40], side: [-30, 30] },
    },
    {
      name: 'lowerJaw', parent: 'skull', part: 'head', at: 0.1, offset: [0, -0.015, 0.02], direction: -22,
      length: 0.07, thickness: [0.035, 0.022], mass: 0.3, isSeverable: true,
      joint: { kind: 'hinge', bend: [0, 30] },
    },
    {
      name: 'ear', parent: 'skull', part: 'head', isMirrored: true, at: 0.45, offset: [0.085, 0, -0.005],
      direction: 90, length: 0.03, thickness: [0.014, 0.018], mass: 0.02, isSeverable: true,
      joint: { kind: 'ball', bend: [-5, 5], twist: [-5, 5], side: [-5, 5] },
    },
    {
      name: 'eye', parent: 'skull', part: 'head', isMirrored: true, at: 0.6, offset: [0.03, 0, 0.072],
      direction: 0, length: 0.008, thickness: [0.012, 0.012], mass: 0.01, isSeverable: true,
      joint: { kind: 'ball', bend: [-25, 25], side: [-35, 35] },
    },
    {
      // from the breastbone out to the shoulder
      name: 'shoulderBlade', parent: 'chest', part: 'leg', isMirrored: true, at: 0.85, offset: [0.02, 0, 0],
      direction: 0, splay: 90, length: 0.17, thickness: [0.04, 0.055], mass: 0.8, isSeverable: true,
      joint: { kind: 'ball', bend: [-20, 20], twist: [-20, 20], side: [-30, 30], slide: [-0.03, 0.03] },
    },
    {
      name: 'upperArm', parent: 'shoulderBlade', part: 'leg', isMirrored: true, at: 1, offset: [0.01, 0, 0],
      direction: -90, splay: 6, length: 0.31, thickness: [0.052, 0.038], mass: 2, isSeverable: true,
      joint: { kind: 'ball', bend: [-180, 60], twist: [-60, 60], side: [-90, 90],
        living: { bend: [-180, 85], twist: [-95, 90], side: [-140, 90] } },
    },
    {
      name: 'forearm', parent: 'upperArm', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -90, splay: 4, length: 0.26, thickness: [0.038, 0.026], mass: 1.2, isSeverable: true,
      // the twist turns the palm over
      joint: { kind: 'ball', bend: [-145, 0], twist: [-85, 85],
        // hanging with the palm back the forearm is turned all the way in: living, it turns out past a thumb up
        living: { bend: [-170, 25], twist: [-175, 85] } },
    },
    {
      name: 'metacarpus', parent: 'forearm', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -90, length: 0.075, thickness: [0.028, 0.03], mass: 0.3, isSeverable: true,
      // working, the wrist bends further to the little finger than it gives limp
      joint: { kind: 'ball', bend: [-60, 70], side: [-30, 30], living: { side: [-45, 30] } },
    },
    // the knuckles
    {
      name: 'frontToes', parent: 'metacarpus', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0], direction: -90,
      length: 0.015, thickness: [0.028, 0.022], mass: 0.08, isSeverable: true,
      joint: { kind: 'hinge', bend: [-30, 90] },
    },
    ...fingers,
    ...createDigit({
      name: 'thumb', tipName: 'thumbTip', parent: 'metacarpus', at: 0.3, offset: [-0.03, 0, 0.005], direction: -90,
      splay: -30, middle: { name: 'thumbMiddle', length: 0.026 }, length: [0.032, 0.022], thickness: [0.015, 0.012, 0.01], mass: 0.05,
    }),
    {
      name: 'thigh', parent: 'pelvis', part: 'leg', isMirrored: true, at: 0, offset: [0.095, 0, 0],
      direction: -90, length: 0.43, thickness: [0.08, 0.052], mass: 8, isSeverable: true,
      joint: { kind: 'ball', bend: [-120, 30], twist: [-40, 40], side: [-45, 45],
        living: { bend: [-120, 50], twist: [-75, 40], side: [-95, 45] } },
    },
    {
      name: 'shank', parent: 'thigh', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -90, length: 0.41, thickness: [0.052, 0.034], mass: 3.5, isSeverable: true,
      joint: { kind: 'hinge', bend: [0, 145] },
    },
    {
      // the arch, from the ankle down to the ball of the foot
      name: 'metatarsus', parent: 'shank', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -26, length: 0.14, thickness: [0.036, 0.028], mass: 0.9, isSeverable: true,
      joint: { kind: 'hinge', bend: [-30, 45] },
    },
    {
      name: 'hindToes', parent: 'metatarsus', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0], direction: 0,
      length: 0.02, thickness: [0.025, 0.02], mass: 0.1, isSeverable: true,
      joint: { kind: 'hinge', bend: [-60, 40] },
    },
    ...toes,
    // the big toe, on the inner side and in line with the others
    ...createDigit({
      name: 'hindThumb', tipName: 'hindThumbTip', parent: 'hindToes', at: 1, offset: [-0.032, -0.006, 0],
      direction: 0, length: [0.03, 0.022], thickness: [0.015, 0.014, 0.011], mass: 0.05,
    }),
  ],
};
