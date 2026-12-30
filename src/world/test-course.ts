/** The stations of the test course: what stands on each, and where its run starts and ends. */
import type { Block } from './obstacle-course';

export interface Station {
  id: string;
  /** all stations run toward +z from z = 0, side by side along x */
  x: number;
  blocks: readonly Block[];
  /** how far along z a run goes; also keeps a runner from leaving the floor */
  end: number;
}

/** meters between neighboring stations */
const SPACING = 8;
/** thickness of ramp slabs */
const SLAB = 0.2;
const WIDTH = 2;

/** a flat-topped box standing on the floor */
const box = (x: number, z: number, length: number, height: number, width = WIDTH): Block => ({
  size: [width, height, length],
  position: [x, height / 2, z + length / 2],
});

/** a slab whose top runs from height `from` at `z` to height `to` at `z + run` */
const ramp = (x: number, z: number, run: number, from: number, to: number, width = WIDTH): Block => {
  const angle = Math.atan2(to - from, run);
  return {
    size: [width, SLAB, Math.hypot(run, to - from)],
    position: [x, (from + to) / 2 - (Math.cos(angle) * SLAB) / 2, z + run / 2 + (Math.sin(angle) * SLAB) / 2],
    rotation: [-angle, 0, 0],
  };
};

const STEP_RISE = 0.18;
const STEP_RUN = 0.45;
const STEPS = 5;

const stairs = (x: number): Block[] => {
  const flight = Array.from({ length: STEPS }, (_, i) => i);
  const top = 3 + STEPS * STEP_RUN;
  return [
    ...flight.map((i) => box(x, 3 + i * STEP_RUN, STEP_RUN, (i + 1) * STEP_RISE)),
    box(x, top, 1.5, STEPS * STEP_RISE),
    ...flight.map((i) => box(x, top + 1.5 + i * STEP_RUN, STEP_RUN, (STEPS - i) * STEP_RISE)),
  ];
};

/** gentle up, steeper down, then steep up to a drop */
const ramps = (x: number): Block[] => [
  ramp(x, 2, 3, 0, 0.8),
  box(x, 5, 1, 0.8),
  ramp(x, 6, 1.4, 0.8, 0),
  ramp(x, 9, 1, 0, 1),
  box(x, 10, 1, 1),
];

const ledge = (x: number): Block[] => [box(x, 3, 1.5, 0.25), box(x, 4.5, 1.5, 0.6), box(x, 6, 2, 1.1)];

const gap = (x: number): Block[] => [ramp(x, 2, 1.5, 0, 0.5), box(x, 3.5, 2, 0.5), box(x, 6, 2, 0.5), ramp(x, 8, 1.5, 0.5, 0)];

const BEAM_HEIGHT = 0.5;
const beam = (x: number): Block[] => [
  ramp(x, 2, 1.5, 0, BEAM_HEIGHT, 1),
  box(x, 3.5, 0.5, BEAM_HEIGHT, 1),
  { size: [0.25, 0.15, 4], position: [x, BEAM_HEIGHT - 0.075, 6] },
  box(x, 8, 0.5, BEAM_HEIGHT, 1),
  ramp(x, 8.5, 1.5, BEAM_HEIGHT, 0, 1),
];

/** hip, chest and reach high */
const wall = (x: number): Block[] => [box(x, 3, 0.6, 1, 3), box(x, 6.5, 0.6, 1.5, 3), box(x, 10, 0.6, 2.1, 3)];

/** blocks from shin high to above reach, floor between them to set off from */
const HEIGHTS = [0.2, 0.4, 0.7, 1.1, 1.6, 2.2, 3];
const heights = (x: number): Block[] => HEIGHTS.map((height, i) => box(x, 3 + i * 3.7, 1.2, height, 3));

/** a wall with a ceiling reaching back toward the start */
const ceiling = (x: number): Block[] => [box(x, 7, 0.6, 3, 4), { size: [4, 0.3, 4], position: [x, 2.85, 5], isRoof: true }];

const log = (x: number, z: number, radius: number): Block => ({ size: [radius, WIDTH], position: [x, radius * 0.8, z], rotation: [0, 0, Math.PI / 2] });
const rock = (x: number, z: number, size: number, turn: number): Block => ({
  size: [size, size * 0.5, size * 1.2],
  position: [x, size * 0.08, z],
  rotation: [0.25, turn, 0.18],
});

const rough = (x: number): Block[] => [
  log(x, 2.5, 0.08),
  log(x, 3.5, 0.16),
  rock(x - 0.3, 5, 0.7, 0.4),
  rock(x + 0.4, 5.6, 0.5, 1.3),
  rock(x, 6.6, 0.9, 2.2),
  rock(x - 0.4, 7.7, 0.6, 0.9),
  rock(x + 0.3, 8.4, 0.7, 1.8),
  log(x, 9.5, 0.25),
];

/** radius of the turn from flat to upright, the steps it is built in, and how high the straight face goes on */
const CURVE = { radius: 3, parts: 9, rise: 2 };

/** a ramp that gets steeper and steeper until it is upright, with a top to stand on */
const curve = (x: number): Block[] => {
  const { radius, parts, rise } = CURVE;
  const step = Math.PI / 2 / parts;
  let [z, height] = [3, 0];
  const slab = (angle: number, length: number): Block => {
    const [run, up] = [Math.cos(angle) * length, Math.sin(angle) * length];
    const block: Block = {
      size: [WIDTH, SLAB, length],
      position: [x, height + up / 2 - (Math.cos(angle) * SLAB) / 2, z + run / 2 + (Math.sin(angle) * SLAB) / 2],
      rotation: [-angle, 0, 0],
    };
    [z, height] = [z + run, height + up];
    return block;
  };
  const bend = Array.from({ length: parts }, (_, i) => slab((i + 0.5) * step, radius * step));
  const face = slab(Math.PI / 2, rise);
  return [...bend, face, box(x, z, 3, height)];
};

const LAYOUT: readonly { id: string; build: (x: number) => Block[]; end: number }[] = [
  { id: 'flat', build: () => [], end: 12 },
  { id: 'stairs', build: stairs, end: 11 },
  { id: 'ramps', build: ramps, end: 13 },
  { id: 'ledge', build: ledge, end: 10 },
  { id: 'gap', build: gap, end: 11 },
  { id: 'beam', build: beam, end: 11 },
  { id: 'wall', build: wall, end: 12.5 },
  { id: 'ceiling', build: ceiling, end: 9 },
  { id: 'rough', build: rough, end: 11 },
  { id: 'heights', build: heights, end: 29 },
  { id: 'curve', build: curve, end: 8 },
];

export const STATIONS: readonly Station[] = LAYOUT.map(({ id, build, end }, i) => {
  const x = (i - (LAYOUT.length - 1) / 2) * SPACING;
  return { id, x, end, blocks: build(x) };
});

/** one slab under all stations, its top at y = 0 */
export const COURSE_FLOOR: Block = { size: [LAYOUT.length * SPACING + 20, 1, 60], position: [0, -0.5, 10] };
