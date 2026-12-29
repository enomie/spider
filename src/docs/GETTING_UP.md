# Getting up: design

Purpose: how a limp body gets back into its movement; the home of this topic (stage 7 of
[UNIFICATION.md](UNIFICATION.md)). Read before changing posture, turning over or standing up. Status: **design, partly
built**; the rules under Goal are binding.

Built so far:
- Posture and roles are sensed and shown (`core/posture.ts`, `core/creature-posture.ts`, `render/posture-view.ts`).
- The wolf spider gets up by its muscles (`core/get-up.ts`): on its belly it stands up (`core/stand-up.ts`), only on its
  back it turns over first by its posture (`core/roll-over.ts`), from a side only where standing up fails. It often
  fails from its back or side.
- A muscle turn-over for any body (`core/turn-over.ts`, `core/reach.ts`) is drafted; the game does not use it.
- All other animals and the humanoid are still blended between poses (`core/rise.ts`). This breaks M17.

## Goal
A limp creature, skeleton animal or humanoid gets back into its movement by acting on how it lies right now.

Rules (binding, see M17 to M19 and C7 in [REQUIREMENTS.md](REQUIREMENTS.md)):
- Every creature has front limbs (arms) and hind limbs; turning over from the back may give them different moves.
- Always read the center of mass and the rotation of the body, and act on both.
- Behavior follows position: on its belly it only stands up, only on its back it turns over first. Alike for every animal.
- It moves only by the push of its own limbs. No blended poses, no forces from outside, no rebuild somewhere else.
- No collider is ever ignored, including its own parts.
- One system for all body plans. It replaces `rise.ts`, the key poses, and the timed sequences in `roll-over.ts` and
  `stand-up.ts`.
- Failing is allowed: it stays limp, rests and tries something else.

## Mechanics first
Rolling over means getting the centre of mass over an edge of the body. Gravity does the rest.

- **Which way:** over the long axis. Over head or tail the centre of mass would have to rise much higher.
- **What it costs:** the more the body's cross section is wider than high, or has edges, the higher the lift. A rounded
  trunk is cheaper than the box colliders used now.
- **What is in the way:** a leg stretched out on the roll side props the body like an outrigger. It has to go under
  the trunk.
- **Where the weight is:** a spider's sits in the abdomen, behind the legs' hips, so the rear legs have the leverage.
  The waist lets the front turn ahead of the abdomen.
- **Past the edge** nothing has to push any more; the legs only catch the fall.

### Spiders (tarantula studies)
They roll sideways. On the roll side the rear legs are pulled far under the front body as a prop, the legs opposite
push; front legs may hook into the ground and pull. Which way and which leg varies between tries: no fixed sequence.
Sources: [McBride et al.](https://sicb.org/?p=25819), [O'Donnell et al.](https://sicb.org/?p=11020) (abstracts only).

### Tried
A rounded trunk and fixed prop angles for the rear legs, put into the timed sequence: no reliable gain. Then the prop
was aimed at a place beside the front body on the ground side, and the rear feet came close to it: clearly fewer turns
than without. Other places were not tried this way. `solveLeg` does not find such folded poses from the rest angles.
A shift of the start by a hair changes the count noticeably, so a test set this small cannot show small gains: it needs
many more positions.

Turning over now acts by the posture (`core/roll-over.ts`): on positions not used for tuning it succeeds more often and
faster than the timed sequence, far from always. The leg angles are still fixed ones found by search, not places for the
feet.

### Search for moves (`scripts/tune-turn-over`)
`node scripts/tune-turn-over.mjs <animal id | all> [generations]` bundles and runs `scripts/tune-turn-over.ts`: a random
search (cross entropy) for the moves of `core/turn-over.ts`, front and hind limbs apart for each roll side. It counts
from how many lies on the back they work and measures on lies not seen while searching; the `OUT` environment variable
names a file for the result. It takes long and loads the whole machine. First short runs worked for the wolf spider and
the humanoid in part, not for crab and tiger; no result is taken into the game.

### Vertebrates (general knowledge, not yet checked against a study)
1. Side to belly: head and neck lift and lead, the trunk follows segment by segment, the legs gather under it.
2. Standing up: which end rises first depends on the animal; the head and neck shift the weight.

## Three layers
```
sense  ->  decide (per limb)  ->  act (joint motors)
   ^                                        |
   +------------ physics world <------------+
```

### Sense, every tick
- Where down is, seen from the trunk: on belly, on a side, on the back, head up or down.
- The ground under and around it, by ray casts, so slopes, steps and logs count.
- Per limb: does its end touch something, is it free, is it trapped under the body.
- Is the trunk turning, and which way.

### Decide: one role per limb
| Role | When | Aim of the limb's end |
|---|---|---|
| prop | rear legs on the side it rolls towards | far under the trunk, carrying the edge it rolls over |
| clear | other limbs on that side | close to the trunk, out of the way |
| push | touching ground on the other side | down and outward, turning the trunk on |
| swing | free and high | across the trunk, to carry the weight over |
| catch | trunk tipping towards it | to the ground, ahead of the fall |
| free | trapped under the trunk | out from under it |
| plant | on the belly | on the ground where it would stand |
| lift | all planted | stretch until the trunk is at standing height |

There is no timetable. A role changes when what is sensed changes.

### Act
- A limb gets a target point for its end, not fixed angles.
- Angles come from the one IK core that walking uses (`core/ik.ts`; for the muscles of a ragdoll `core/reach.ts`).
- Targets move at a limited speed; motors are as strong as needed to carry the body, not stronger.

## Body plan as data
The controller knows no animal. Each body plan lists: its limbs (end segment, side, front or back), which segments are
trunk, which may bend while getting up (waist, spine, neck), and its standing foot positions from the movement.

## Stuck
If the trunk has not turned or risen for a while: relax, then change one thing: the other side, a wider swing, or first
drawing all limbs free. Downhill is tried first.

## Hand over
The movement takes over the feet where they stand and the trunk where it is. This needs a new entry into the movement
(start from a given pose); today a fresh creature is built and blended over.

## Order of work, each step checked before the next
| # | Step | Done when | State |
|---|---|---|---|
| 1 | Sense: show per limb contact, role and down in the debug view | roles look right in every lying position | built |
| 2 | Wolf spider: plant and lift from the belly | stands on flat ground, slope and bumps | flat ground only |
| 3 | Wolf spider: from the side, then the back | succeeds in most positions of the test set, rate agreed first | open |
| 4 | Hand over without rebuild | nothing moves at the moment of hand over | a short blend is left |
| 5 | Tiger, as second body plan; the crab must turn onto its belly too | same controller, only data added | open |
| 6 | Other arthropods and animals | same | open |
| 7 | Humanoid and chimpanzee | same; balance on two legs | open |
| 8 | Delete the old systems | one system left | open |

Test set: a fixed list of lying positions on flat ground, slopes and bumps. Every change reports how many of them
succeed and how long it takes.

## Risks
- Rules per role may not turn a body with a heavy abdomen over. Step 3 shows this early; fallback is to tune how far and
  fast limbs swing by search, keeping the rules.
- Balance on two legs may need more than roles per limb (shifting the weight on purpose). Unproven.
- Joint ranges made for walking are too tight for getting up; each body plan states the wider ones.

## Open questions
1. How often must it succeed before it counts, and may a rare position stay unsolved?
2. May joints and waist give more while limp than while walking?
3. May the old blended getting up stay for the other animals until their step is done? It does so today.
