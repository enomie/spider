/** Stand-ins of the demo for what a game hands in. */
import type { Holdable } from '../shared/holdable';

export const PISTOL: Holdable = {
  grips: {
    main: { wrist: [-0.009, -0.058, -0.109], fingers: [-0.05, 0.43, 0.9], palm: [0.97, -0.19, 0.14], curl: { fingers: 70, index: 30, thumb: 20 } },
    support: { wrist: [0.046, -0.054, -0.084], fingers: [-0.15, 0.42, 0.9], palm: [-0.96, -0.3, -0.02], curl: { fingers: 60, index: 60, thumb: 10 } },
  },
  sight: { rear: [0, 0.062, -0.03], zoom: 0.85 },
  carry: {
    ready: { at: [0.02, -0.11, 0.36], elbows: { main: [-1, -0.3, -0.2], support: [1, -0.3, -0.2] } },
    aimed: { at: [0, 0, 0.48], elbows: { main: [0, -0.7, -0.72], support: [0, -0.7, -0.72] } },
  },
  muzzle: [0, 0.03, 0.15],
  slot: 'thigh',
  spares: { count: 5, at: 0.55, size: [0.025, 0.11, 0.035] },
  mass: 1.1,
  fire: { interval: 0.18, isAutomatic: false, rounds: 12, kick: { back: 0.7, up: 3 } },
  magazine: { wrist: [0.03, -0.14, -0.1], fingers: [-0.1, 0.45, 0.9], palm: [-0.3, 0.9, -0.3], curl: { fingers: 50, index: 40, thumb: 20 } },
};

/** a heavy machine gun at the size of the game's model, its origin at the pistol grip */
export const RIFLE: Holdable = {
  grips: {
    main: { wrist: [-0.069, -0.037, -0.099], fingers: [0.54, 0.69, 0.47], palm: [0.69, -0.05, 0.72], curl: { fingers: 70, index: 30, thumb: 20 } },
    support: { wrist: [0.075, -0.055, 0.1], fingers: [-0.57, 0.78, 0.27], palm: [-0.64, 0.68, 0.37], curl: { fingers: 45, index: 45, thumb: 10 } },
  },
  sight: { rear: [0.025, 0.22, 0.12], zoom: 0.75 },
  carry: {
    ready: { at: [-0.015, -0.038, -0.05], elbows: { main: [-0.71, -0.34, -0.62], support: [0.15, -0.98, 0.16] } },
    aimed: { at: [0, 0, 0], elbows: { main: [-0.79, -0.56, -0.23], support: [0.17, -0.97, 0.19] } },
  },
  muzzle: [0, 0.09, 0.8],
  slot: 'backRight',
  spares: { count: 3, at: 1.45, size: [0.07, 0.13, 0.05] },
  mass: 11,
  fire: { interval: 0.1, isAutomatic: true, rounds: 60, kick: { back: 0.35, up: 0.7 } },
  magazine: { wrist: [0.06, -0.08, 0.02], fingers: [-0.5, 0.1, 0.85], palm: [-0.5, 0.85, 0], curl: { fingers: 50, index: 50, thumb: 20 } },
  anchor: { on: 'shoulderPocket', at: [-0.051, 0.022, -0.165] },
  bladed: -0.393,
};

/** a tube on top of the shoulder, its sight beside it on the side of the head */
export const LAUNCHER: Holdable = {
  grips: {
    main: { wrist: [-0.072, -0.074, -0.089], fingers: [0.46, 0.76, 0.46], palm: [0.69, -0.72, -0.03], curl: { fingers: 70, index: 30, thumb: 20 } },
    support: { wrist: [0.096, -0.033, 0.088], fingers: [-0.71, 0.55, 0.43], palm: [-1.0, 0.04, -0.09], curl: { fingers: 60, index: 60, thumb: 10 } },
  },
  sight: { rear: [0.111, 0.194, 0.14], zoom: 0.75 },
  carry: {
    ready: { at: [0, 0, 0], elbows: { main: [-0.28, -0.95, 0.11], support: [-0.03, -0.74, 0.67] } },
    aimed: { at: [0, 0, 0], elbows: { main: [-0.28, -0.95, 0.17], support: [0.03, -0.79, 0.61] } },
  },
  muzzle: [0, 0.1, 0.45],
  slot: 'backLeft',
  spares: { count: 4, at: 2.45, size: [0.045, 0.16, 0.045] },
  mass: 9,
  fire: { interval: 1, isAutomatic: false, rounds: 1, kick: { back: 1.6, up: 1.5 } },
  magazine: { wrist: [0.07, 0.03, 0.36], fingers: [-0.4, 0.1, 0.9], palm: [-0.8, 0.5, -0.2], curl: { fingers: 50, index: 50, thumb: 20 } },
  anchor: { on: 'shoulderTop', at: [-0.01, 0.087, -0.251] },
};

export const HOLDABLES = { pistol: PISTOL, rifle: RIFLE, launcher: LAUNCHER } as const satisfies Record<string, Holdable>;
export type HoldableName = keyof typeof HOLDABLES;
