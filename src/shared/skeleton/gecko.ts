/**
 * The gecko, sized like a large tokay gecko (Gekko gecko). All lengths, thicknesses, masses and joint ranges are
 * estimates, to be tuned by eye.
 */
import { createDigit } from './digits';
import type { SegmentDefinition, SkeletonDefinition } from './skeleton-definition';

const TAIL_SEGMENTS = 8;
const NECK_SEGMENTS = 2;

const neck: SegmentDefinition[] = Array.from({ length: NECK_SEGMENTS }, (_, i) => ({
  name: `neck${i + 1}`,
  parent: i ? `neck${i}` : 'chest',
  part: 'neck',
  at: 1,
  offset: [0, 0, 0],
  direction: 8,
  length: 0.012,
  thickness: [0.013, 0.013],
  mass: 0.004,
  joint: { kind: 'ball', bend: [-30, 30], twist: [-20, 20], side: [-40, 40] },
  isSeverable: true,
}));

const tail: SegmentDefinition[] = Array.from({ length: TAIL_SEGMENTS }, (_, i) => {
  const thickness = (index: number) => 0.003 + 0.011 * (1 - index / TAIL_SEGMENTS) ** 1.5;
  return {
    name: `tail${i + 1}`,
    parent: i ? `tail${i}` : 'pelvis',
    part: 'tail',
    at: i ? 1 : 0,
    offset: [0, 0, 0],
    // sinks to the ground and lies along it
    direction: [190, 196, 196, 188, 182, 180, 180, 180][i]!,
    length: 0.019,
    thickness: [thickness(i), thickness(i + 1)],
    mass: 0.0025,
    joint: { kind: 'ball', bend: [-35, 35], twist: [-15, 15], side: [-40, 40] },
    isSeverable: true,
  };
});

/** the five toes of one foot, fanned from the inner to the outermost */
function createFoot(end: 'front' | 'hind', parent: string): SegmentDefinition[] {
  const thumb = end === 'front' ? ['thumb', 'thumbTip'] : ['hindThumb', 'hindThumbTip'];
  const toes = [
    { name: thumb[0]!, tipName: thumb[1]!, splay: -76, length: 0.006 },
    { name: `${end}Inner`, tipName: `${end}InnerTips`, splay: -36, length: 0.008 },
    { name: `${end}Toes`, tipName: `${end}Tips`, splay: 2, length: 0.009 },
    { name: `${end}Outer`, tipName: `${end}OuterTips`, splay: 38, length: 0.009 },
    { name: `${end}Outmost`, tipName: `${end}OutmostTips`, splay: 74, length: 0.007 },
  ];
  return toes.flatMap(({ name, tipName, splay, length }) =>
    createDigit({
      name, tipName, parent, at: 1, offset: [0, 0, 0], direction: 0, splay,
      // the pad at the end is wider than the toe
      length: [length, length * 0.8], thickness: [0.003, 0.0025, 0.0035], mass: 0.0004,
    }),
  );
}

export const GECKO: SkeletonDefinition = {
  rootHeight: 0.035,
  segments: [
    {
      name: 'pelvis', part: 'trunk', at: 0, offset: [0, 0, 0.0096], direction: 0,
      length: 0.0204, thickness: [0.015, 0.019], mass: 0.025, isSeverable: false,
    },
    {
      name: 'lowerBack', parent: 'pelvis', part: 'trunk', at: 1, offset: [0, 0, 0], direction: 2,
      length: 0.045, thickness: [0.019, 0.022], mass: 0.04, isSeverable: false,
      joint: { kind: 'ball', bend: [-20, 25], twist: [-10, 10], side: [-35, 35] },
    },
    {
      name: 'chest', parent: 'lowerBack', part: 'trunk', at: 1, offset: [0, 0, 0], direction: 0,
      length: 0.045, thickness: [0.022, 0.016], mass: 0.035, isSeverable: false,
      joint: { kind: 'ball', bend: [-20, 25], twist: [-15, 15], side: [-35, 35] },
    },
    ...neck,
    {
      name: 'skull', parent: `neck${NECK_SEGMENTS}`, part: 'head', at: 1, offset: [0, 0.002, 0], direction: -6,
      length: 0.045, thickness: [0.019, 0.007], mass: 0.018, isSeverable: true,
      joint: { kind: 'ball', bend: [-40, 40], twist: [-30, 30], side: [-50, 50] },
    },
    {
      name: 'lowerJaw', parent: 'skull', part: 'head', at: 0.15, offset: [0, -0.009, 0], direction: -9,
      length: 0.036, thickness: [0.008, 0.004], mass: 0.003, isSeverable: true,
      joint: { kind: 'hinge', bend: [0, 40] },
    },
    {
      name: 'eye', parent: 'skull', part: 'head', isMirrored: true, at: 0.35, offset: [0.012, 0.009, 0],
      direction: 0, splay: 55, length: 0.003, thickness: [0.0075, 0.0075], mass: 0.001, isSeverable: true,
      joint: { kind: 'ball', bend: [-20, 20], side: [-25, 25] },
    },
    {
      name: 'shoulderBlade', parent: 'chest', part: 'leg', isMirrored: true, at: 0.75, offset: [0.01, 0, 0],
      direction: -15, splay: 75, length: 0.01, thickness: [0.007, 0.007], mass: 0.002, isSeverable: true,
      joint: { kind: 'slide', bend: [-25, 25], slide: [-0.003, 0.003] },
    },
    {
      name: 'upperArm', parent: 'shoulderBlade', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -12, splay: 70, length: 0.028, thickness: [0.0075, 0.0055], mass: 0.004, isSeverable: true,
      joint: { kind: 'ball', bend: [-70, 70], twist: [-30, 30], side: [-60, 60],
        living: { twist: [-165, 90], side: [-65, 60] } },
    },
    {
      name: 'forearm', parent: 'upperArm', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -68, splay: 8, length: 0.025, thickness: [0.0055, 0.004], mass: 0.003, isSeverable: true,
      joint: { kind: 'hinge', bend: [-90, 70],
        living: { bend: [-90, 145], side: [-70, 110] } },
    },
    {
      name: 'metacarpus', parent: 'forearm', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -40, splay: 20, length: 0.008, thickness: [0.004, 0.0035], mass: 0.001, isSeverable: true,
      joint: { kind: 'hinge', bend: [-40, 90] },
    },
    ...createFoot('front', 'metacarpus'),
    {
      name: 'thigh', parent: 'pelvis', part: 'leg', isMirrored: true, at: 0.118, offset: [0.011, 0, 0],
      direction: -8, splay: 72, length: 0.033, thickness: [0.0095, 0.0065], mass: 0.007, isSeverable: true,
      joint: { kind: 'ball', bend: [-70, 70], twist: [-30, 30], side: [-60, 60],
        living: { bend: [-70, 95], twist: [-150, 125], side: [-115, 60] } },
    },
    {
      name: 'shank', parent: 'thigh', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -60, splay: 5, length: 0.031, thickness: [0.0065, 0.0045], mass: 0.004, isSeverable: true,
      joint: { kind: 'hinge', bend: [-80, 80],
        living: { bend: [-80, 145], side: [-75, 95] } },
    },
    {
      name: 'metatarsus', parent: 'shank', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -30, splay: 30, length: 0.011, thickness: [0.0045, 0.0038], mass: 0.0015, isSeverable: true,
      joint: { kind: 'hinge', bend: [-60, 60] },
    },
    ...createFoot('hind', 'metatarsus'),
    ...tail,
  ],
};
