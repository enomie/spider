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
};
