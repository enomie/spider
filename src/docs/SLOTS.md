# Slots, drawing and picking up

Status: binding. Extends [HANDS_AND_WEAPONS.md](HANDS_AND_WEAPONS.md) for the humanoid.

## Slots

- A **slot** is a place on the body that keeps one weapon: on the thigh (pistol), and two upright side by side on the back
  (machine gun left, rocket launcher right). A weapon names where it starts (`app/holdables.ts`). A back weapon fits
  either back slot: picked up, it takes the free one, the right one first. Where slots lie is in
  `core/skeleton/slots.ts`. A slot moves with its bone.

## Backpack

- One pack in the middle of the back, the weapon slots beside it. Its data is `shared/backpack.ts`, its place
  `core/skeleton/back-frame.ts`, its drawing `render/backpack-view.ts`. There is the jetpack with its status light, a
  rucksack and a parachute pack; the demo chooses with a dropdown (`app/backpack-choice.ts`).
- Key 4 takes it into the right hand and back: the mount brings it round the side to the hanging hand, where it hangs
  (`core/skeleton/pack-carry.ts`). Taking a weapon puts it back first.
- The drop key lets it fall; picked up like anything else, it goes back onto the back.

## The back mount

- A back weapon is not reached for behind the back: its mount lifts it round beside the body and offers it level over
  the shoulder of its side (`core/skeleton/slots.ts`). There the right hand takes it; stowing goes the same way back. The mount itself is not drawn.

## Drawing and stowing

- Keys go by slot, not by weapon: 1 the thigh, 2 the right back slot, 3 the left one. An empty slot's key does
  nothing. The same key, or another one, puts the one out away first.
- The hand goes to the slot, takes the weapon and brings it forward; stowing goes the same way back. A weapon only
  changes place when the hand is there. The order of the parts is in `core/skeleton/draw.ts`.
- Jumping upright, the weapon stays in the hands. Where no hand is free (on all fours) it is back in its slot.

## Magazines

- The spares of every weapon sit on the belt (`shared/belt.ts`, counts in `app/holdables.ts`, as many as the game
  carries). Reloading takes the fullest; the one taken out keeps what is left in it. An empty one is gone from view.

## Letting go and picking up

- One key takes the nearest thing lying on the ground: the figure walks there, stoops and takes it. A weapon goes to
  its slot; a crate stays in the hands until the key is pressed again.
- A key lets fall what is in the hands; limp it falls too. Slots keep theirs.

## Where it is built

| Part | File |
|---|---|
| where slots lie and the way of the back mount | `core/skeleton/slots.ts` |
| draw, stow, take up: the way of hand and weapon | `core/skeleton/draw.ts` |
| belt points, magazines drawn | `shared/belt.ts`, `render/belt-view.ts` |
| rounds and spares | `app/fire-control.ts` |
| drop, pick up, what is drawn where | `app/animal-actor.ts`, errands and keys `main.ts` |

## Keys

Core functions have the near keys, test modes give way to them. The list is the controls hint in `app/locales`.
