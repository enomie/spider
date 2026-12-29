import { balanceOf } from '../balance';
import { adaptGait } from '../gait';
import type { SeveredPiece } from '../severing';
import type { CreatureContext } from './context';
import type { CreaturePose } from './types';

/** share of lost legs from which a creature limps fully */
const FULL_LIMP = 1 / 3;

/** Lost leg segments: gait, balance and limp follow what is left. `drawn` is the pose on screen. */
export function createCondition(ctx: CreatureContext, drawn: CreaturePose, poses: readonly CreaturePose[], cancelCharge: () => void) {
  const { gait, legs } = ctx;
  const definedPhases = legs.map((leg) => leg.phase);

  const adapt = (): void => {
    const isIntact = legs.map((leg) => leg.state.segmentCount === leg.chain.segments.length);
    const { phases, swingFraction } = adaptGait(gait, definedPhases, isIntact);
    legs.forEach((leg, i) => (leg.phase = phases[i]!));
    ctx.walking = { ...gait, swingFraction };
    ctx.balance = balanceOf(isIntact);
    if (ctx.balance.isDowned) cancelCharge();
    ctx.limp = Math.min(1, isIntact.filter((whole) => !whole).length / legs.length / FULL_LIMP);
  };

  const setSegmentCount = (i: number, count: number): void => {
    for (const each of poses) each.legs[i]!.segmentCount = count;
  };

  const sever = (i: number, segment: number): SeveredPiece | null => {
    const leg = legs.at(i);
    const to = leg?.state.segmentCount ?? 0;
    if (!leg || i < 0 || segment < 0 || segment >= to) return null;
    const points = drawn.legs[i]!.points.slice(segment, to + 1).map((point) => point.clone());
    setSegmentCount(i, segment);
    leg.cutAt = ctx.age;
    adapt();
    return { leg: i, from: segment, to, points };
  };

  const heal = (): void => {
    legs.forEach((leg, i) => setSegmentCount(i, leg.chain.segments.length));
    adapt();
  };

  return { sever, heal };
}
