/** For tests: every demo weapon in every slot it can be kept in. */
import { HOLDABLES } from '../../app/holdables';
import type { Holdable, SlotName } from '../../shared/holdable';

export const CARRIED: readonly (readonly [name: string, slot: SlotName, holdable: Holdable])[] = Object.entries(HOLDABLES).flatMap(
  ([name, holdable]) => (holdable.slot === 'thigh' ? (['thigh'] as const) : (['backLeft', 'backRight'] as const))
    .map((slot) => [name, slot, holdable] as const),
);
