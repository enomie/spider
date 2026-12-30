/**
 * The tiger, sized like a large male. Overall size, skull length, tail length and mass follow the ranges in
 * ../REFERENCES.md. Segment lengths, thicknesses, masses per segment and joint ranges are estimates.
 */
import { createDigit } from './digits';
import type { SegmentDefinition, SkeletonDefinition } from './skeleton-definition';

export const TAIL_SEGMENTS = 8;
export const NECK_SEGMENTS = 3;
const NECK = { length: 0.28, thickness: [0.13, 0.11], mass: 14, direction: 35, arch: 20 } as const;

const tail: SegmentDefinition[] = Array.from({ length: TAIL_SEGMENTS }, (_, i) => {
  // slim where it leaves the rump, thins out quickly and then slowly
  const thickness = (index: number) => 0.03 + 0.04 * (1 - index / TAIL_SEGMENTS) ** 2;
  return {
    name: `tail${i + 1}`,
    parent: i ? `tail${i}` : 'pelvis',
    part: 'tail',
    at: i ? 1 : 0,
    offset: [0, 0, 0],
    // carries the line of the spine on, sinks and turns up again toward the tip
    direction: [188, 200, 214, 228, 230, 220, 204, 186][i]!,
    length: 0.12,
    thickness: [thickness(i), thickness(i + 1)],
    mass: 0.4,
    joint: { kind: 'ball', bend: [-35, 35], twist: [-15, 15], side: [-35, 35] },
    isSeverable: true,
  };
});

/** the neck as a chain: the same length, mass and reach, however many segments share them */
function createNeck(count: number): SegmentDefinition[] {
  const { length, thickness, mass, direction, arch } = NECK;
  const thicknessAt = (i: number) => thickness[0] + ((thickness[1] - thickness[0]) * i) / count;
  return Array.from({ length: count }, (_, i) => {
    const range = (total: number) => [-total / count, total / count] as const;
    return {
      name: `neck${i + 1}`,
      parent: i ? `neck${i}` : 'chest',
      part: 'neck',
      at: 1,
      offset: [0, i ? 0 : 0.03, 0],
      // a slight S: steeper in the middle than at both ends
      direction: direction + arch * (Math.sin((Math.PI * (i + 0.5)) / count) - 2 / Math.PI),
      length: length / count,
      thickness: [thicknessAt(i), thicknessAt(i + 1)],
      mass: mass / count,
      joint: { kind: 'ball', bend: range(60), twist: range(40), side: range(60) },
      isSeverable: true,
    };
  });
}

/** the four toes of a paw, from the inner to the outer */
const createToes = (end: 'front' | 'hind'): SegmentDefinition[] =>
  [-0.03, -0.01, 0.01, 0.03].flatMap((across, i) =>
    createDigit({
      name: `${end}Digit${i + 1}`, tipName: `${end}Tips${i + 1}`, parent: `${end}Toes`, at: 1,
      offset: [across, -0.026, -0.008], direction: 0,
      length: [0.024, 0.024], thickness: [0.017, 0.015, 0.012], mass: 0.075,
    }),
  );

export const createTiger = (neckSegments: number = NECK_SEGMENTS): SkeletonDefinition => ({
  rootHeight: 0.81,
  segments: [
    {
      name: 'pelvis', part: 'trunk', at: 0, offset: [0, 0, 0.06], direction: 0,
      length: 0.24, thickness: [0.11, 0.17], mass: 30, isSeverable: false,
    },
    {
      name: 'lowerBack', parent: 'pelvis', part: 'trunk', at: 1, offset: [0, 0, 0], direction: 5,
      length: 0.3, thickness: [0.17, 0.2], mass: 35, isSeverable: false,
      joint: { kind: 'ball', bend: [-30, 35], twist: [-10, 10], side: [-20, 20] },
    },
    {
      name: 'chest', parent: 'lowerBack', part: 'trunk', at: 1, offset: [0, 0, 0], direction: 0,
      length: 0.45, thickness: [0.21, 0.18], mass: 60, isSeverable: false,
      joint: { kind: 'ball', bend: [-20, 30], twist: [-15, 15], side: [-20, 20] },
    },
    ...createNeck(neckSegments),
    {
      name: 'skull', parent: `neck${neckSegments}`, part: 'head', at: 1, offset: [0, 0.02, 0], direction: -12,
      length: 0.33, thickness: [0.125, 0.06], mass: 13, isSeverable: true,
      joint: { kind: 'ball', bend: [-45, 45], twist: [-40, 40], side: [-40, 40] },
    },
    {
      name: 'lowerJaw', parent: 'skull', part: 'head', at: 0.2, offset: [0, -0.08, 0], direction: -16,
      length: 0.22, thickness: [0.05, 0.035], mass: 1.5, isSeverable: true,
      joint: { kind: 'hinge', bend: [0, 50] },
    },
    {
      name: 'ear', parent: 'skull', part: 'head', isMirrored: true, at: 0.12, offset: [0.085, 0.085, 0],
      direction: 105, length: 0.09, thickness: [0.042, 0.018], mass: 0.1, isSeverable: true,
      joint: { kind: 'ball', bend: [-60, 40], twist: [-60, 60], side: [-35, 35] },
    },
    {
      name: 'eye', parent: 'skull', part: 'head', isMirrored: true, at: 0.5, offset: [0.066, 0.058, 0],
      direction: -5, length: 0.02, thickness: [0.026, 0.026], mass: 0.05, isSeverable: true,
      joint: { kind: 'ball', bend: [-25, 25], side: [-30, 30] },
    },
    {
      name: 'shoulderBlade', parent: 'chest', part: 'leg', isMirrored: true, at: 0.7, offset: [0.13, 0.13, 0],
      direction: -60, length: 0.32, thickness: [0.06, 0.09], mass: 4, isSeverable: true,
      joint: { kind: 'slide', bend: [-25, 25], slide: [-0.05, 0.05] },
    },
    {
      name: 'upperArm', parent: 'shoulderBlade', part: 'leg', isMirrored: true, at: 1, offset: [0.02, 0, 0],
      direction: -135, length: 0.34, thickness: [0.095, 0.065], mass: 5, isSeverable: true,
      joint: { kind: 'ball', bend: [-60, 60], twist: [-20, 20], side: [-25, 25],
        living: { bend: [-80, 90], twist: [-45, 40], side: [-65, 25] } },
    },
    {
      name: 'forearm', parent: 'upperArm', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -85, length: 0.3, thickness: [0.07, 0.045], mass: 3.5, isSeverable: true,
      joint: { kind: 'hinge', bend: [-90, 60],
        living: { bend: [-180, 60] } },
    },
    {
      name: 'metacarpus', parent: 'forearm', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -70, length: 0.12, thickness: [0.048, 0.042], mass: 0.9, isSeverable: true,
      joint: { kind: 'hinge', bend: [-25, 100] },
    },
    // the pad of the paw, and four toes side by side in front of it
    {
      name: 'frontToes', parent: 'metacarpus', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0], direction: 0,
      length: 0.05, thickness: [0.048, 0.042], mass: 0.3, isSeverable: true,
      joint: { kind: 'hinge', bend: [-70, 70] },
    },
    ...createToes('front'),
    // on the inside and higher up: it never touches the ground
    ...createDigit({
      name: 'thumb', tipName: 'thumbTip', parent: 'metacarpus', at: 0.45, offset: [-0.05, 0, 0.01], direction: -35,
      length: [0.035, 0.03], thickness: [0.022, 0.018, 0.012], mass: 0.1,
    }),
    {
      name: 'thigh', parent: 'pelvis', part: 'leg', isMirrored: true, at: 0.125, offset: [0.13, 0, 0],
      direction: -60, length: 0.4, thickness: [0.13, 0.07], mass: 9, isSeverable: true,
      joint: { kind: 'ball', bend: [-60, 70], twist: [-20, 20], side: [-30, 30],
        living: { bend: [-105, 125], twist: [-45, 30], side: [-45, 55] } },
    },
    {
      name: 'shank', parent: 'thigh', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -130, length: 0.34, thickness: [0.075, 0.042], mass: 4.5, isSeverable: true,
      joint: { kind: 'hinge', bend: [-60, 70],
        living: { bend: [-70, 110] } },
    },
    {
      name: 'metatarsus', parent: 'shank', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0],
      direction: -82, length: 0.17, thickness: [0.044, 0.04], mass: 1.2, isSeverable: true,
      joint: { kind: 'hinge', bend: [-90, 40] },
    },
    // the pad of the paw, and four toes side by side in front of it
    {
      name: 'hindToes', parent: 'metatarsus', part: 'leg', isMirrored: true, at: 1, offset: [0, 0, 0], direction: 0,
      length: 0.05, thickness: [0.046, 0.042], mass: 0.3, isSeverable: true,
      joint: { kind: 'hinge', bend: [-70, 70] },
    },
    ...createToes('hind'),
    // a real tiger has none: asked for, so hind paws can grip like front paws
    ...createDigit({
      name: 'hindThumb', tipName: 'hindThumbTip', parent: 'metatarsus', at: 0.45, offset: [-0.05, 0, 0.01], direction: -35,
      length: [0.035, 0.03], thickness: [0.022, 0.018, 0.012], mass: 0.1,
    }),
    ...tail,
  ],
});

export const TIGER = createTiger();
