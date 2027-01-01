# Slots, drawing and picking up

Status: binding. Extends [HANDS_AND_WEAPONS.md](HANDS_AND_WEAPONS.md) for the humanoid.

## Slots

- A **slot** is a place on the body that keeps one weapon: on the thigh (pistol), on the back (machine gun), on the
  back crossing it (rocket launcher). Each weapon names its slot (`app/holdables.ts`); where slots lie is in
  `core/skeleton/slots.ts`. A slot moves with its bone.

## Drawing and stowing

- A slot key asks for its weapon; the same key, or another one, puts the one out away first.
- The hand goes to the slot, takes the weapon and brings it forward; stowing goes the same way back. A weapon only
  changes place when the hand is there. To the back the way leads over the shoulder (`core/skeleton/draw.ts`).
- Where no hand is free (on all fours, in the air) a weapon is back in its slot.

Open: on the way behind the back the arm cannot follow cleanly, the elbow turns over at once (worst with the rocket
launcher).

## Picking up

- One key takes the nearest thing lying on the ground: the figure walks there, stoops and takes it. A weapon goes to
  its slot; a crate stays in the hands until the key is pressed again.
- Limp, only what is in the hands falls; slots keep theirs.

## Keys

Core functions have the near keys, test modes give way to them. The list is the controls hint in `app/locales`.
