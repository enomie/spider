/** The idle base of a creature of the kit: standing, it breathes. */
import { computeIdleWave } from '../idle-wave';
import type { CreatureContext } from './context';
import type { CreaturePose } from './types';

/** one breath: seconds, and how far what breathes rises and falls as a share of its height */
const BREATH = { period: 2.6, depth: 0.025 };
/** slower than this it stands */
const STILL = 1e-3;

/**
 * It breathes with its rear where no leg hangs on it, else as a whole. To be applied before the legs are solved, so a
 * whole body rises on its planted feet. `easeShare` is how much of the way the breathing comes or goes in this tick.
 */
export function createBreathing(ctx: CreatureContext, pose: CreaturePose) {
  const { definition, chain, legs } = ctx;
  const last = definition.body.length - 1;
  /** 0..1, how much of it shows */
  let amount = 0;

  return (easeShare: number): void => {
    const isStill = ctx.mode === 'attached' && !ctx.charge.isHeld && ctx.velocity.length() < STILL;
    amount += ((isStill ? 1 : 0) - amount) * easeShare;
    const isRearFree = last > 0 && !legs.some((leg) => leg.state.bodyNode === last);
    const rise = computeIdleWave(ctx.age, BREATH.period) * definition.body[last]!.size[1] * BREATH.depth * amount;
    pose.bodyNodes.forEach((node, i) => {
      if (!isRearFree || i === last) node.addScaledVector(chain.nodes[i]!.up, rise);
    });
  };
}
