# Getting up: design

Purpose: how a limp body gets back into its movement; the home of this topic (stage 7 of
[UNIFICATION.md](UNIFICATION.md)). Read before changing posture or getting up. Status: **working, with open points** (`core/get-up.ts`);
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
| Is it down on something and does the belly point toward the ground, at all? | the movement takes over in the same tick |
| else: is it down on something? | turns over; stops in the tick the belly points down |
| else | falls |

- Turning over: short sequences of muscle aims, the same list for every body, found by a search over the bodies
  (`core/get-up.ts`).
- Taking over (`core/takeover.ts`): the first pose shown is the one it lies in. Hands and feet step onto where the
  movement stands, left and right together, with the step planner's swing, the trunk levelling on its belly. The pairs
  already planted push the trunk up so the next can get under it. Then the trunk goes to where the movement has it, only
  as far as the planted limbs reach. Joints turn and the trunk travels no faster than a bounded speed.

## What made turning over possible
- Muscles that work get many more solver iterations (`ragdoll.ts`): with few, the motors passed almost none of their
  force through light leg segments under a heavy trunk.
- Box shaped trunks are rounded, so rolling does not have to lift the weight over an edge.
- Limp creature legs pitch further than walking ones, to reach the ground beyond the back.

## Open
- While the legs fold under the trunk a foot can be off its planted spot for a moment: joint ranges and speed.
- A trunk that cannot get further within a short patience goes on anyway rather than stay lying.
- The push-and-draw rule alone (one side pushes) turns no body from its back, so the searched sequences stay. They are
  tried in a fixed order; choosing by position would be faster (the crab takes longest).

## Mechanics
Rolling over means getting the center of mass over an edge of the body, over the long axis. A wide or edged cross section
needs a higher lift, a limb stretched out on the roll side props the body like an outrigger.
Spider studies (abstracts only): they roll sideways, rear legs pulled under as a prop, the legs opposite push
([McBride et al.](https://sicb.org/?p=25819), [O'Donnell et al.](https://sicb.org/?p=11020)).
