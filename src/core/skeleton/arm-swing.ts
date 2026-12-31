/** What an arm does off the ground beyond hanging: swinging against its legs, and what a gait style adds. */
import type { GaitState } from './gait-state';
import type { Rig } from './rig';
import { styleWave } from './style-pose';
import type { createTwoLegs } from './two-legs';

/** what the joints of the arms turn from the standing shape, radians */
export interface ArmTurns {
  /** of an upper arm or forearm, positive back */
  swung: (bone: number) => number;
  /** of an upper arm, out from the body to its side */
  spread: (bone: number) => number;
  /** each finger bone closed on the one before */
  fist: number;
}

export function createArmSwing(twoLegs: ReturnType<typeof createTwoLegs>, { chains, feet }: Rig) {
  /** `coil` and `dt` as `armSwing` of two legs takes them; to be asked once a pose */
  return (state: GaitState, coil: number, dt: number): ArmTurns => {
    const swung = new Map<number, number>();
    const spread = new Map<number, number>();
    chains.forEach(({ upper, lower }, chain) => {
      if (!feet[chain]!.isFront) return;
      // the right arm half a stride on from the left
      for (const [bone, isUpper] of [[upper, true], [lower, false]] as const) {
        const own = isUpper ? styleWave(state, 'armSwing', chain * 0.5) : -styleWave(state, 'elbow', chain * 0.5);
        swung.set(bone, twoLegs.armSwing(isUpper, feet[chain]!.side, state, coil, dt) + own);
      }
      // out from the body, each arm to its side
      spread.set(upper, (chain === 0 ? 1 : -1) * styleWave(state, 'armAway', chain * 0.5));
    });
    return { swung: (bone) => swung.get(bone) ?? 0, spread: (bone) => spread.get(bone) ?? 0, fist: twoLegs.fist(state.running) };
  };
}
