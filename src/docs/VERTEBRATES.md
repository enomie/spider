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
- The human on all fours is the same body in another stance (`src/shared/skeleton/humanoid-all-fours.ts`), moved by the
  locomotion of the animals and bent in the joints of the upright body. Jumping, ducking and gaits come with it.
- Open: the upright gait on top of the same base; climbing shared; the legs' calm swing done in joint angles.

