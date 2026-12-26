import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { createRandom, type LeafShape } from '../core';

interface Outline {
  /** share of the length taken by the stalk */
  stalk: number;
  /** widest half width relative to the length */
  halfWidth: number;
  /** half width along the blade, 0 at its base and 1 at its end */
  width: (t: number) => number;
  /** how far the edge at the base reaches back, for the lobes of a heart */
  lobe: number;
}

const OUTLINES: Record<Exclude<LeafShape, 'needles' | 'frond'>, Outline> = {
  lanceolate: { stalk: 0.12, halfWidth: 0.13, lobe: 0, width: (t) => Math.sin(Math.PI * t ** 0.8) },
  ovate: { stalk: 0.2, halfWidth: 0.28, lobe: 0, width: (t) => Math.sin(Math.PI * t ** 0.65) * (1 - 0.15 * t) },
  heart: { stalk: 0.28, halfWidth: 0.4, lobe: 0.14, width: (t) => (t < 0.2 ? 0.8 + t : Math.cos((t - 0.2) / 0.8 * (Math.PI / 2)) ** 0.9) },
  grass: { stalk: 0, halfWidth: 0.06, lobe: 0, width: (t) => Math.min(1, 0.6 + 2 * t) * (1 - t ** 3) },
};

const STEPS = 10;
/** half width of the stalk relative to the leaf length */
const STALK_WIDTH = 0.012;
/** how far the edges of a blade stand above the midrib, relative to its half width */
const FOLD = 0.25;
/** total downward turn of a leaf at full droop, in radians */
const MAX_DROOP = 2.6;

const BLADE = new Color(0x4f9a32);
const MIDRIB = new Color(0x9fce62);
const STALK = new Color(0x6da33c);

/**
 * A leaf of length one: base at the origin, pointing along +Z, upper side toward +Y.
 * It bends toward -Y along its length.
 */
export function createLeafGeometry(shape: LeafShape, droop: number): BufferGeometry {
  if (shape === 'needles') return createNeedleSprig(droop);
  if (shape === 'frond') return createFrond(droop);
  const outline = OUTLINES[shape];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  /** point and upward normal of the midrib at a share of the whole length */
  const spine = (share: number): { point: Vector3; normal: Vector3 } => {
    const point = new Vector3();
    const parts = 24;
    for (let part = 0; part < parts; part++) {
      const angle = -droop * MAX_DROOP * share * ((part + 0.5) / parts);
      point.y += (Math.sin(angle) * share) / parts;
      point.z += (Math.cos(angle) * share) / parts;
    }
    const angle = -droop * MAX_DROOP * share;
    return { point, normal: new Vector3(0, Math.cos(angle), -Math.sin(angle)) };
  };

  /** adds a cross-section of three points: left edge, midrib, right edge */
  const addRow = (share: number, halfWidth: number, back: number, edge: Color, middle: Color): void => {
    const { point, normal } = spine(share);
    const behind = spine(Math.max(0, share - back)).point;
    for (const side of [-1, 0, 1]) {
      const vertex = side === 0 ? point : behind.clone().addScaledVector(normal, halfWidth * FOLD);
      positions.push(side * halfWidth, vertex.y, vertex.z);
      (side === 0 ? middle : edge).toArray(colors, colors.length);
    }
    const last = positions.length / 3 - 3;
    if (last === 0) return;
    for (const column of [0, 1]) {
      const low = last - 3 + column;
      const high = last + column;
      indices.push(low, low + 1, high, low + 1, high + 1, high);
    }
  };

  if (outline.stalk > 0) {
    addRow(0, STALK_WIDTH, 0, STALK, STALK);
    addRow(outline.stalk, STALK_WIDTH, 0, STALK, STALK);
  }
  for (let step = 0; step <= STEPS; step++) {
    const t = step / STEPS;
    const share = outline.stalk + (1 - outline.stalk) * t;
    const back = outline.lobe * Math.max(0, 1 - t * 4);
    addRow(share, outline.halfWidth * Math.max(0, outline.width(t)), back, BLADE, MIDRIB);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const NEEDLE = new Color(0x2c5e33);
const NEEDLE_TIP = new Color(0x4f8a48);
const NEEDLE_PAIRS = 12;
/** needles stand around the sprig in this many rows */
const NEEDLE_ROWS = 4;
const NEEDLE_LENGTH = 0.28;
const NEEDLE_WIDTH = 0.014;

/** a short shoot of length one along +Z, set with needles all around */
function createNeedleSprig(droop: number): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const bend = (z: number) => -droop * 0.5 * z * z;
  const add = (x: number, y: number, z: number, color: Color) => {
    positions.push(x, y + bend(z), z);
    color.toArray(colors, colors.length);
  };
  for (let pair = 0; pair < NEEDLE_PAIRS; pair++) {
    const z = pair / NEEDLE_PAIRS;
    for (let row = 0; row < NEEDLE_ROWS; row++) {
      const around = (row / NEEDLE_ROWS) * Math.PI * 2 + pair * 0.8;
      const x = Math.cos(around) * NEEDLE_LENGTH * 0.75;
      const y = Math.sin(around) * NEEDLE_LENGTH * 0.45;
      add(0, 0, z - NEEDLE_WIDTH * 2, NEEDLE);
      add(0, 0, z + NEEDLE_WIDTH * 2, NEEDLE);
      add(x, y, z + NEEDLE_LENGTH * 0.7, NEEDLE_TIP);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

const PINNA_PAIRS = 12;
/** longest leaflet relative to the frond */
const PINNA_LENGTH = 0.22;
/** half width of a leaflet where it starts */
const PINNA_WIDTH = 0.035;

/** a fern frond of length one along +Z: a midrib with leaflets on both sides, getting shorter toward the tip */
function createFrond(droop: number): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const sag = (z: number) => -droop * 0.55 * z * z;
  const add = (x: number, z: number, color: Color) => {
    positions.push(x, sag(z), z);
    color.toArray(colors, colors.length);
  };
  const random = createRandom(7);
  for (let pair = 0; pair < PINNA_PAIRS; pair++) {
    const z = 0.12 + (0.86 * pair) / PINNA_PAIRS;
    const length = PINNA_LENGTH * Math.sin(Math.PI * (0.2 + 0.75 * (pair / PINNA_PAIRS)));
    for (const side of [-1, 1]) {
      // each leaflet its own length and slant
      const own = length * (0.65 + 0.55 * random());
      add(0, z - PINNA_WIDTH, BLADE);
      add(side * own, z + own * (0.3 + 0.5 * random()), MIDRIB);
      add(0, z + PINNA_WIDTH, BLADE);
    }
  }
  for (const [from, to] of [[0, 0.34], [0.34, 0.67], [0.67, 1]] as const) {
    add(-STALK_WIDTH, from, STALK);
    add(STALK_WIDTH, from, STALK);
    add(0, to, STALK);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}
