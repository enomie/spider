/**
 * Where the leg of a paw is mounted and where its paw belongs, with its girdle where it is or some way on: what the
 * footholds are looked for from.
 */
import { MathUtils, Matrix4, Vector3 } from 'three';
import type { FootworkSettings } from '../../shared/skeleton/animal-motion';
import type { Surface } from '../surface';
import type { Limb } from '../step-planner';
import type { Girdle } from './body-path';
import type { Paws } from './paw';
import { FLOOR, STEEP } from './paw';

/** the most ground ahead may lie lower for a paw to reckon with it, and the least that counts, meters */
const DROP_AHEAD = 0.3;
const DROP_LEAST = 0.12;
/** least two feet of a girdle keep between each other, side to side, on one that goes aside, meters */
const APART = 0.12;

export function createPawPlaces(surface: Surface, feet: Paws, mover: FootworkSettings, heightNow: () => number, widthNow: () => number) {
  type Leg = Paws[number];
  const side = new Vector3();
  const ahead = new Vector3();
  const basis = new Matrix4();

  const hipShift = new Vector3();
  let isAbreast = false;
  const setAbreast = (value: boolean): void => {
    isAbreast = value;
  };
  const jointOf = ({ definition: { mount, isFront } }: Leg, girdle: Girdle, target: Vector3): Vector3 => {
    side.crossVectors(girdle.up, girdle.forward);
    target.copy(girdle.point).addScaledVector(side, mount.x).addScaledVector(girdle.up, mount.y).addScaledVector(girdle.forward, mount.z);
    return isFront ? target : target.add(hipShift);
  };

  /** the limb of a paw with its girdle `moved` meters on, looking `further` meters ahead of that */
  const limbOf = (leg: Leg, girdle: Girdle, curving: number, moved: number, further = 0, travel = girdle.forward): Limb => {
    const { rest, isFront, side: hand } = leg.definition;
    const isSteep = girdle.up.y < STEEP;
    const spread = isSteep && isFront ? mover.embrace.width : isSteep ? 0 : (isFront ? mover.turnSpread.front : mover.turnSpread.rear) * curving;
    const reachAhead = isSteep && isFront ? mover.embrace.ahead : 0;
    const { limb } = leg;
    jointOf(leg, girdle, limb.joint).addScaledVector(travel, moved);
    limb.body.copy(girdle.point).addScaledVector(travel, moved);
    limb.up.copy(girdle.up);
    side.crossVectors(girdle.up, girdle.forward).normalize();
    limb.frame.setFromRotationMatrix(basis.makeBasis(side, girdle.up, ahead.crossVectors(side, girdle.up)));
    limb.home.copy(limb.body)
      .addScaledVector(side, rest.x * (1 + widthNow()) + hand * spread)
      .addScaledVector(girdle.forward, rest.z + reachAhead)
      .addScaledVector(girdle.up, -heightNow());
    limb.place.copy(limb.home).addScaledVector(travel, further);
    // going aside, the leading foot takes the step out and the other only closes up, so the legs never cross
    const across = travel.dot(side) * further;
    if (!isAbreast && travel !== girdle.forward && across !== 0) limb.place.addScaledVector(side, across * hand < 0 ? -across : 0);
    // and no foot is set down past the one that stands
    const other = travel === girdle.forward ? undefined : feet.find((each) => each !== leg && each.definition.isFront === isFront);
    if (other && !other.isSwinging) {
      const clear = ahead.copy(limb.place).sub(other.point).dot(side) * hand;
      if (clear < APART) limb.place.addScaledVector(side, (APART - clear) * hand);
    }
    if (moved + further > 0 && girdle.up.y >= FLOOR) lowerToLanding(limb);
    return limb;
  };

  /** going down, the hips are lower when the paw lands than they are now: it looks for its foothold from there */
  const lowerToLanding = (limb: Limb): void => {
    const height = heightNow();
    const below = surface.groundBelow(limb.place, height / 2, height + DROP_AHEAD);
    if (below === null) return;
    const fall = limb.body.y - height - below;
    const counted = Math.min(fall, DROP_AHEAD) * MathUtils.smoothstep(fall, DROP_LEAST / 2, DROP_LEAST * 1.5);
    if (counted <= 0) return;
    for (const point of [limb.body, limb.joint, limb.home, limb.place]) point.y -= counted;
  };

  const setHipShift = (shift: Vector3): void => {
    hipShift.copy(shift);
  };

  return { setAbreast, setHipShift, jointOf, limbOf };
}

export type PawPlaces = ReturnType<typeof createPawPlaces>;
