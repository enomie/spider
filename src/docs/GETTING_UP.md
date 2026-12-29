# Getting up: design

Purpose: how a limp body gets back into its movement; the home of this topic (stage 7 of
[UNIFICATION.md](UNIFICATION.md)). Read before changing posture or getting up. Status: **partly working** (`core/get-up.ts`); the
rules under Goal are binding, what does not work yet is listed below.

## Goal
Rules (binding, see M17 to M19 and C7 in [REQUIREMENTS.md](REQUIREMENTS.md)):
- One rule for every body: arthropods, four paws, humanoid. They differ by data only.
- It moves only by the muscle motors of its limbs pushing against contacts in the physics world. No blended poses, no
  timeline of poses, no forces from outside, no rebuild somewhere else.
- Read how it lies, then act on that.

## The rule
| Lies | Does |
|---|---|
| on its belly, or level as it stands | puts hands and feet under itself, or takes its standing angles |
| on its back or a side | A) draws hands and feet close to the body, then reads how it is tipped; B) pushes off once with the limbs of the other side (the other ones stay drawn in); C) starts over at A from the new angle |

- With no tilt it keeps the side it had. A push that was in vain is followed by a harder one; after the hardest it takes
  the other side.
- **Can it stand?** Asked every tick: trunk level as it stands, center of mass over the hands and feet on the ground.
  Then the movement takes over. A creature of the kit may be low: its movement raises it on its planted feet. A skeleton
  has to push itself up nearly to standing height first, since its movement starts upright.
- Where a limb should go is a point; the joint angles for it are searched within the joint ranges. No angles per animal.

## What made turning over possible
- Muscles that work get many more solver iterations (`ragdoll.ts`): with few, the motors passed almost none of their
  force through light leg segments under a heavy trunk.
- Box shaped trunks are rounded, so rolling does not have to lift the weight over an edge.
- Limp creature legs pitch further than walking ones, to reach the ground beyond the back.

## Open
- **Only the wolf spider gets from its back to standing** in the check, and only barely: small changes to the rule flip
  the result. The shore crab stays on its back, the tiger stops on its side.
- The humanoid gets onto its front but does not push itself up to standing; balance on two legs is unsolved.
- At the hand over the knees of a creature can jump as its legs are solved anew, and a skeleton can jump by what is left
  to standing height.

## Mechanics
Rolling over means getting the center of mass over an edge of the body, over the long axis. A wide or edged cross section
needs a higher lift, a limb stretched out on the roll side props the body like an outrigger.
Spider studies (abstracts only): they roll sideways, rear legs pulled under as a prop, the legs opposite push
([McBride et al.](https://sicb.org/?p=25819), [O'Donnell et al.](https://sicb.org/?p=11020)).
