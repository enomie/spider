/**
 * A pack worn in the middle of the back, as data. Pack space: x left, y up, z ahead from the middle of the chest
 * bone, meters.
 */
import type { Triple } from './holdable';

export interface Backpack {
  color: number;
  /** pockets, flaps and handles on the shell */
  extras?: readonly { size: Triple; at: Triple; color: number }[];
  /** its boxes: size (width, height, depth) and middle */
  shell: { size: Triple; at: Triple };
  /** a strip on its outside that shows the wearer's state */
  light?: { size: Triple; at: Triple };
  /** short tubes under it, narrowing downward */
  nozzles?: { top: number; bottom: number; length: number; at: readonly Triple[] };
}

export const JETPACK: Backpack = {
  color: 0x55584f,
  shell: { size: [0.19, 0.24, 0.09], at: [0, -0.02, -0.155] },
  light: { size: [0.14, 0.022, 0.012], at: [0, 0.07, -0.204] },
  nozzles: { top: 0.032, bottom: 0.022, length: 0.05, at: [[-0.05, -0.165, -0.155], [0.05, -0.165, -0.155]] },
};

export const RUCKSACK: Backpack = {
  color: 0x5b6b3a,
  shell: { size: [0.22, 0.3, 0.12], at: [0, -0.03, -0.17] },
  extras: [
    { size: [0.16, 0.13, 0.035], at: [0, -0.09, -0.247], color: 0x46532c },
    { size: [0.22, 0.06, 0.13], at: [0, 0.12, -0.175], color: 0x46532c },
  ],
};

export const PARACHUTE: Backpack = {
  color: 0x9a7b45,
  shell: { size: [0.22, 0.34, 0.08], at: [0, -0.04, -0.15] },
  extras: [
    { size: [0.18, 0.11, 0.03], at: [0, 0.05, -0.205], color: 0x6f5730 },
    // the ripcord handle
    { size: [0.05, 0.025, 0.02], at: [-0.07, -0.13, -0.2], color: 0x8b1a1a },
  ],
};

export const BACKPACKS = { jetpack: JETPACK, rucksack: RUCKSACK, parachute: PARACHUTE } as const;
export type BackpackName = keyof typeof BACKPACKS;
