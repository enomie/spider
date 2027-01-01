# Hands: holding weapons, aiming, carrying

Status: **built** in the kit and the demo, not yet in the game. Covers M22, under M17, M23 and M24
([REQUIREMENTS.md](REQUIREMENTS.md)). Slots, drawing, magazines, picking up and keys: [SLOTS.md](SLOTS.md).

## Where what is

| Part | File |
|---|---|
| data of a held thing: grips, sight, muzzle, mass, fire, carry styles, body anchor, slot, spares | `shared/holdable.ts`, demo data `app/holdables.ts` |
| boxes of a weapon, drawn and measured alike | `shared/holdable-shape.ts`, `render/holdable-view.ts` |
| aim: trunk, neck and head; where the weapon lies and the hands go | `core/skeleton/grip-pose.ts` |
| the arm: one source at a time, travel between sources | `core/skeleton/arm-pose.ts`, `arm-travel.ts` |
| reaching a hand frame within joint ranges | `solveArm` in `core/ik.ts` |
| weight, sway and recoil | `core/skeleton/weapon-spring.ts` |
| changing the magazine | `core/skeleton/reload.ts`, trigger and rounds `app/fire-control.ts` |
| crate: lift, carry, set down | `core/skeleton/carry.ts`, demo errand `app/crate-task.ts` |
| bending over, center of mass | `core/skeleton/stoop.ts` |
| things in no hands | `app/loose-thing.ts` |
| facing apart from travel | `app/armed-input.ts`, turning standing `core/skeleton/walk.ts` |

## How it works

**One owner per arm.** Each tick one source gives a hand target (place, turn, side of the elbow, digits): the ground,
free (hanging, swinging, leaping), or a grip on something held. A change of source moves the target at a limited speed;
no pose is mixed. A grip that is itself on a way is followed closely, only elbow and bones taking their time, so that
the elbow swivels over instead of jumping where a joint binds.

**The weapon leads, not the hand.** Its place comes from a body anchor (eye, shoulder pocket, top of the shoulder) and
the aim line; the hands go to its grips. Trunk and head share the aim. Aiming brings the sight line through the eye, by
the neck first, the rest by the shoulder. Held ready as much as aimed, the barrel points at the target.

**Mass.** What is held swings on damped springs with steps, turns and recoil; the view does not. A carried crate counts
into the center of mass, which the hips keep over the feet, and slows the walk.

**Parts end by arrival.** Drawing, reloading and carrying go on when hand and thing are there; there is no timeline.

**Moving.** Standing, the body keeps after the aim with real steps. Walking any way and ducked, grips and sights hold.
Sprinting turns where it goes and lowers the weapon. Jumping keeps it in the hands.

**Seeing through the sights.** First person: the camera is the aiming eye of the drawn figure, with its own arms.
Third person: over the shoulder. A shot leaves the drawn muzzle for what the sights show (`app/shooting.ts`).

**Loose things** are rigid bodies. The crate turns about the vertical only, so that it can always be lifted; lying, it
can be stepped on.

## Decisions

- The own IK, extended. A fully simulated or motor-driven body was rejected: exact grips are cheaper and testable, and
  there stays one IK (M24). Physics starts when a figure goes limp.
- Springs that carry a weapon are no fake animation: they move a thing, and the body follows with its own joints.
- Right-handed only. Only the human can turn a hand freely enough; the other animals hold nothing.
- A back weapon comes by its mount: the hand reaching behind the back looked broken.

## Checked by tests

Grips and sight over the aim range, turning and walking armed, nothing of weapon or forearm in trunk and head, drawing
without a jump, slots clear of the body, jumping armed, reload, crate, picking up (`*.test.ts` beside the modules).
They measure distances and jumps, not whether a movement looks natural: that is judged by eye.

## Open

- Held, slung and mounted things are not kept out of the world (M23); the mount arms are not checked against the body.
- No holster or strap is drawn; a weapon taken into the hand shifts a little where the wrist does not turn far enough.
- Drawing moves the arm only: trunk, shoulder and head do not join in.
- Ammunition cannot be restocked. No sounds.
- The crate does not tip over.
- The game: `scripts/sync-spider.mjs` there copies no skeleton yet, so no soldier holds its weapon with this.
- Cost per soldier is not measured ([PERFORMANCE.md](PERFORMANCE.md)).
