/** Stand-ins of the demo for what a game hands in. */
import type { Holdable } from '../shared/holdable';

export const PISTOL: Holdable = {
  grips: {
    main: { wrist: [-0.025, -0.025, -0.085], fingers: [0.25, -0.1, 1], palm: [1, 0, -0.25], elbow: [-0.6, -1, 0], curl: { fingers: 55, index: 20, thumb: 15 } },
    support: { wrist: [0.045, -0.05, -0.07], fingers: [-0.4, 0.05, 1], palm: [-1, 0, -0.4], elbow: [0.6, -1, 0], curl: { fingers: 45, index: 45, thumb: 10 } },
  },
  sight: { rear: [0, 0.045, -0.03], eyeDistance: 0.48 },
  muzzle: [0, 0.03, 0.15],
};
