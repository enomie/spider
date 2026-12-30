# Stairs

How the humanoid should take stairs walking, running and ducked. Numbers live in the code.

## What a person does
- **Walking up:** clearly slower than on the flat, one tread per step, lands on the ball and mid foot, trunk a little forward.
  The knee lifts high but not in a hurry; the standing leg pushes the body up.
- **Walking down:** toes reach down first, trunk upright; the standing knee bends and lowers the body, the swinging leg stays
  fairly straight. Slower than on the flat.
- **Running up:** forefoot only, short quick contacts, often two treads per stride.
- **Running down:** quick steps on the balls of the feet; off a short flight one leaps the last treads.
- **Ducked:** as walking, shorter and slower, hips kept low and level.
- A tread that does not fit the stride is solved by a shorter step, not a lunge. Running, by a longer flight.

## How games solve it
- The collision the body walks on is often a ramp; the feet are then set onto the treads by IK.
- The pelvis follows one smooth line along the flight, not each step's height.
- The stride is warped to the tread depth, so feet land in the middle of treads.
- Stair motion sets, matched by speed and slope, replace flat ones; IK only finishes.

## What we do with it
| Rule | State |
|---|---|
| Slower on level treads | built, walking and running |
| Shorter step up and down | built, walking |
| Knee clearance settled at lift-off | built |
| Pelvis follows a line through the footholds | built, going up |
| Stride fits the tread depth | open |
| Longer flight when running | partly: slower on stairs, two treads a step |
| Toes first going down | open |

Feet and knees stay computed from planned footholds (`FOOTSTEPS.md`); no motion is blended.
