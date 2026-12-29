# Improvements after the milestones

Purpose: record of improvements and what is left of them. Status: **record**, not binding.

Topics taken up after the planned milestones, all implemented. How they work: [ARCHITECTURE.md](ARCHITECTURE.md).
Values live in the files named there.

| Topic | Test |
|---|---|
| Sharp leg shadows | by eye |
| Perception and debug view | `core/perception.test.ts` |
| Standing creatures come to rest | `core/resting.test.ts` |
| Landing, also on slopes and rubble; bending bodies lower their rear nodes | `core/landing.test.ts` |
| Feet do not jump on obstacles | `core/footfall.test.ts` |
| Charge and jump while walking | `core/jumping.test.ts` |
| Sprint | `core/sprint.test.ts` |

## Left to do

| Topic | What |
|---|---|
| Feel | Judge sprint, run-up jumps and landing in the demo |
| Edges | The body still tips back and forth a little on some obstacles |
| Reach | On round things and rubble a foothold can lie too close under the mount for the joints |
| Perception | Look ahead steers nothing yet; load per foot and vibration; dragline silk to recover a missed landing |
| Landing | Push off unchanged |
| Shadows | Optional contact shadows under the feet |
