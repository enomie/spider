# Plan

## Milestones
Each one ends runnable and tested.

| # | Milestone | Covers |
|---|---|---|
| 1 | Project setup (Vite, TypeScript, Vitest, scripts, i18n), flat test floor, one spider standing from data | C1–C3 |
| 2 | Fast running with gait, footholds and leg solver | M1, M2 |
| 3 | Obstacles, walls, ceilings, edges | M3–M6, M9 |
| 4 | Jumping and falling | M7, M8 |
| 5 | Multi-part body and centipede presets | C4, C5 |
| 6 | Editor panel | C6 |
| 7 | Terrain from `suspension` and full obstacle course | W1–W3 |

Milestone 3 carries the most risk (edge transitions); it comes before anything that builds on it.

## Assumptions (change if wrong)
| Topic | Assumption |
|---|---|
| Control | The player steers one creature directly |
| Terrain | Reused from `suspension`; better obstacles are built here |
| Simulation | Kinematic animation, main thread |
| Look | Simple geometry, no modeled meshes |
| UI language | English and German |

## Open questions
- Should several creatures run at once (swarm)? This affects the budget for ray casts.
- Should creatures later be hit or pushed by physics objects (e.g. a ragdoll on death)?

## To check at setup
- Use the latest package versions. The linter tooling may not yet support the newest TypeScript major; then pin the
  newest supported one (as `suspension` does).
- Dev port: pick a random free one, set only in the Vite config.
