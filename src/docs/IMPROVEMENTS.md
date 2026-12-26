# Improvements after the milestones

Topics taken up after the planned milestones, all implemented. How they work: [ARCHITECTURE.md](ARCHITECTURE.md).
Values live in the files named there.

| Topic | Test |
|---|---|
| Sharp leg shadows | by eye |
| Perception and debug view | `core/perception.test.ts` |
| Standing creatures come to rest | `core/resting.test.ts` |
| Landing | `core/landing.test.ts` |
| Charge and jump while walking | `core/jumping.test.ts` |
| Sprint | `core/sprint.test.ts` |

## Left to do

| Topic | What |
|---|---|
| Feel | Judge sprint, run-up jumps and landing in the demo |
| Hysteresis while moving | Not measured: wobble at outer edges (nothing under a leading leg), foothold switching early in a swing |
| Perception | Look ahead steers nothing yet; load per foot and vibration; dragline silk to recover a missed landing |
| Landing | Bending bodies set rear nodes down at once; no tests on slopes and uneven terrain; push off unchanged |
| Shadows | Optional contact shadows under the feet |
