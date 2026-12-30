# The four backboned animals

Gecko, tiger, chimpanzee and human are the model examples, inherited in this order: what the older one can, the next
one gets and adapts. The fish they all start from is not built.

Ideally each of the four can do all of this:

- duck
- walk and trot
- gallop
- jump off the hind legs and land
- climb walls and ceilings (the human with holds, which are not considered yet)
- climb up and pull itself up, the legs helping

A missing ability is a gap, not a design choice. Build it for the oldest body first, in the shared kit.

## How they share it

- Gaits on all fours are walk, trot and gallop. Tiger and chimpanzee share their footfalls
  (`src/shared/skeleton/quadruped-footfalls.ts`) on floors; climbing keeps its own order.
- Walking upright on the hind legs alone is shared by all four too, not an exception for the human, who only prefers it.
- The human trots and gallops on all fours too. Ducked or crouched it moves much like the chimpanzee. Only the preference for the upright
  gait is the human's own.
- Climbing trees and rock faces is on all four limbs, alike for all of them. Built walls are a different matter.
- Galloping, the hind legs come down far under the belly and lift high; their hocks fold in the swing and stretch in
  the push, which is the push of a take-off too (`hind` in the gaits of an animal).
- A leap comes out of the stride at its moment (`src/core/skeleton/flight.ts`): ducked, the hind paws set down
  together under the body, the forepaws come up, the braced hind legs push. The same standing, walking and galloping.

## Shared base
One movement code for all four; only the upright gait is added on top for the human. In this order, each tested and
merged on its own:

| Step | What | State |
|---|---|---|
| 1 | the human on all fours over the locomotion of the animals | built |
| 2 | ducking, take-off, flight and landing from one code, the upright human too | built: `duck.ts`, `take-off.ts`, `air-legs.ts`, `jump.ts`, `touch-down.ts`; the bodies differ by their motion data |
| 3 | climbing trees and rock faces on all fours from one code | built; one reared up goes down on all fours where the ground turns into a slope |
| 4 | the upright gait on top; what is left of the own code goes | built; the human's own walking code is removed |

- The human on all fours is the same body in another stance (`src/shared/skeleton/humanoid-all-fours.ts`), bent in the
  joints of the upright body.
- Open besides: the legs' calm swing done in joint angles (`src/core/skeleton/limb-range.test.ts` names the tolerance).

## Upright and all fours as one movement
One movement for all four (`src/core/skeleton/stand-up.ts`, `rear-up.ts`): rearing up, walking on the hind legs and
coming down, standing, on the way and for a slope. One human, on two legs or all fours.

Built on two legs, for all four:

| What | Where (`src/core/skeleton/`) |
|---|---|
| walking and running with a flight phase, pace and strides from the legs, weight over the standing foot, arm swing, lean, fists running | `two-legs.ts` |
| the posture: trunk, head, arms, loose hands with the thumbs ahead, flat feet; each animal names its angles | `stand-posture.ts`, the animals' motion data |
| how upright it counts as, in one place | `reared.ts` |
| gait styles, on all fours too | [GAIT_STYLE.md](GAIT_STYLE.md) |

The knees stay slightly bent standing and walking. That is wanted: it leaves room to move.

Missing on two legs, lost with the human's own code and to be built here for all four: jumping, pulling up onto ledges
and walls, planned steps on stairs, the facing view with sidesteps.

Open:
- The posture turns the bones of the finished pose. It should be a layer of the pose like the others.
- The tiger's snout points up when it runs upright.

## Thoughts noted, not decided and not built
- Parts to animate: the human has arms, legs and a lower jaw; the tiger a tail too, which chimpanzee and human keep only
  as a remnant. Spiders have legs, two palps and the mouthparts (chelicerae); antennae are for centipedes and ants.
- Ape, tiger and gecko would use an edge to pull themselves up just as the human does; how the pull-up then runs for each
  body needs thought.
- Every creature, the spider too, can hang from a branch or an edge by one arm only, as in real life.
- The ball the tail starts from (the coccyx) sits too far behind the hind legs and is a little too big, on every
  backboned animal. It belongs between the buttocks, smaller: the tail can then round off backward better, walking
  upright works better and it no longer looks wrong.
- Keys: C ducks, on the human too. A further key, X for instance, makes an animal go upright (X drops off a wall in the
  test level today, so one of the two has to move).
