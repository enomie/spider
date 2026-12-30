# Getting up: design

Purpose: how a limp body gets back into its movement; the home of this topic (stage 7 of
[UNIFICATION.md](UNIFICATION.md)). Read before changing posture or getting up. Status: **to be judged in the demo** (`core/get-up.ts`);
the rules under Goal are binding, what does not work yet is listed below.

## Goal
Rules (binding, see M17 to M19 and C7 in [REQUIREMENTS.md](REQUIREMENTS.md)):
- One rule for every body: arthropods, four paws, humanoid. They differ by data only.
- Falling and turning over are physics: muscle motors of the limbs push against contacts, no forces from outside.
- From belly down the walking code raises the body on planted limbs. No blended poses, no rebuild somewhere else.
- Read how it lies, then act on that.

## The rule
Acts from the first tick a body is limp. Every tick:

| Question | Does |
|---|---|
| Is it down on something with the back clearly up (belly down, limit in `core/get-up.ts`)? | the movement takes over |
| else: is it down on something? | turns over |
| else | falls |

Turning over (`core/get-up.ts`), chosen by how it lies, no stored sequences:
- The side that is higher pushes, tips aimed out of the back; the other reaches over. The two take turns on a fixed
  rhythm, so one draws in or reaches while the other pushes.
- Spine, neck and tail twist toward the roll.
- No limb is flung: each muscle aim moves at a bounded rate (`RATE`).
- A limp body has its limp joint ranges; working muscles get the living ones and have a torque limit, one factor on body weight times the longest limb
  (`MUSCLE`), the same for every joint and body.

Taking over is the movement's part (`core/takeover.ts`).

## State per body
Flat ground, one run per case, from the side and from the back, within a short measuring time. Measured by hand, not by
the test suite; the wolf spider does turn from its back in its test, which gives it longer.

| Turns from | Bodies |
|---|---|
| side and back | zebra spider, scorpion, sci-fi scorpion, banded centipede, ant soldier, tiger, chimpanzee, gecko, humanoid |
| side only | wolf spider, harvestman, ant worker, winged ant, metal spider, shore crab (lands belly down) |
| back only | house centipede |
| neither | dragonfly, cockchafer, sci-fi warrior, sci-fi harvestman, sci-fi tanker, sci-fi mantis |

The failing cases are skipped tests marked "not met" in `core/get-up.test.ts`.

## Honest limits
- The torque factor is far above what a real muscle gives. Lower values have not been tried; do not read it as realism.
- Limp creature legs pitch much further than walking ones (`core/creature-ragdoll.ts`); without that a spider on its
  back cannot push itself over.
- Some turns take long or only just pass the belly-down limit.

## What makes turning over possible
- Muscles that work get many more solver iterations (`ragdoll.ts`): with few, the motors passed almost none of their
  force through light leg segments under a heavy trunk.
- Box shaped trunks are rounded, so rolling does not have to lift the weight over an edge.

## Mechanics
Rolling over means getting the center of mass over an edge of the body, over the long axis. A wide or edged cross section
needs a higher lift, a limb stretched out on the roll side props the body like an outrigger.
Spider studies (abstracts only): they roll sideways, rear legs pulled under as a prop, the legs opposite push
([McBride et al.](https://sicb.org/?p=25819), [O'Donnell et al.](https://sicb.org/?p=11020)).
