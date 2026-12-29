# Getting up: design

Purpose: how a limp body gets back into its movement; the home of this topic (stage 7 of
[UNIFICATION.md](UNIFICATION.md)). Read before changing posture or getting up. Status: **working, with open points** (`core/get-up.ts`);
the rules under Goal are binding, what does not work yet is listed below.

## Goal
Rules (binding, see M17 to M19 and C7 in [REQUIREMENTS.md](REQUIREMENTS.md)):
- One rule for every body: arthropods, four paws, humanoid. They differ by data only.
- It moves only by the muscle motors of its limbs pushing against contacts in the physics world. No blended poses, no
  timeline of poses, no forces from outside, no rebuild somewhere else.
- Read how it lies, then act on that.

## The rule
Acts from the first tick a body is limp: no waiting for it to lie still, no key press, no mode to start. Every tick:

| Question | Does |
|---|---|
| Can the movement take over (trunk near the way it stands, ground close under it)? | hands over in the same tick |
| else: does the belly point toward the ground, at all? | never rolls: hands and feet go down, the rest goes slack; if that does not bring it up, pushes up from the belly |
| else | turns over; stops in the tick the belly points down, and goes on with the next push if it falls back |

- The motions are short sequences of muscle aims, the same list for every body, found by a search over the bodies and
  written in the ends and middles of each joint's own range. The next aim follows as soon as one brings it no nearer.
- The movement takes over from where it is: a creature of the kit and a skeleton rise on their planted feet.

## What made turning over possible
- Muscles that work get many more solver iterations (`ragdoll.ts`): with few, the motors passed almost none of their
  force through light leg segments under a heavy trunk.
- Box shaped trunks are rounded, so rolling does not have to lift the weight over an edge.
- Limp creature legs pitch further than walking ones, to reach the ground beyond the back.

## Open
- At the hand over the pose still snaps visibly: each movement computes its own pose and cannot start from any joint
  angles. Skeletons start level from a trunk that may still be tipped.
- The sequences are tried in a fixed order, nothing picks the one that fits the position, so some bodies (the tiger most)
  take long and move about a lot first. Trying them on a copy of the physics world before moving would choose.
- The scifi warrior lying fresh on its side does not get up.
- The humanoid takes over as soon as its trunk is upright, also while sitting; balance on two legs is not solved.

## Mechanics
Rolling over means getting the center of mass over an edge of the body, over the long axis. A wide or edged cross section
needs a higher lift, a limb stretched out on the roll side props the body like an outrigger.
Spider studies (abstracts only): they roll sideways, rear legs pulled under as a prop, the legs opposite push
([McBride et al.](https://sicb.org/?p=25819), [O'Donnell et al.](https://sicb.org/?p=11020)).
