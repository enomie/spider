/** How an animal on four paws stands: it breathes and looks around. Seconds and degrees, estimates to be tuned by eye. */
import type { IdleSettings } from './animal-motion';

export const QUADRUPED_IDLE: IdleSettings = {
  breath: { period: 3.2, chest: 2, arms: 0 },
  /** its four paws carry it evenly: no shifting of the weight */
  weight: { first: 2.5, every: [4, 9], sway: 0, roll: 0, rate: 1.6 },
  look: { first: 1.5, every: [2, 5], turn: 55, nod: 10, eyes: 22, eyeRate: 12, headRate: 2.5 },
};
