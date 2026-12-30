# Planned footsteps

> The human's own walking code (`upright-*.ts`) is gone; where this names it, read git history. Today's movement:
> [VERTEBRATES.md](VERTEBRATES.md).

Plan, agreed to be written down; each stage waits for the user's OK. It details stages 2 and 4 of
[UNIFICATION.md](UNIFICATION.md), whose rules apply: one system for all, no fake animation, a change is tried on one body
and judged by the user before the others get it.

## Why
| Today | Root cause of | Instead |
|---|---|---|
| each foot looks for its foothold alone, from where the hips are now | short steps and leaps on stairs | footholds are planned ahead, place and time |
| the hips follow the ground under them and are corrected afterwards | lagging, floating, shaking | the body path is computed from the planned footholds |
| joints are solved, then cut back | feet missing their footholds | the solver knows the limits and the knee direction |

This follows how physics-based character control and simulations do it: contacts first, the body from them. Games often
play and blend recorded motion instead; the project rules exclude that.

## Parts
1. **Footstep plan** (new, shared): the next few footholds of every foot, each with place, surface and time of touch
   down, from speed, turning and gait. A foothold lies where the whole foot has room (a tread, not its edge). Kept while
   it stays valid; replanned when steering or ground change.
2. **Body path** (extends `skeleton/body-path.ts`): for each girdle a path over the planned footholds that every
   standing leg reaches. Height and speed change smoothly; the center of mass stays over or between the contacts as the
   gait asks. Flight phases are ballistic.
3. **Swing:** from foothold to foothold, clearing what the plan knows lies between.
4. **Solve:** one pass for trunk and legs within joint ranges (stage 1 of the unification).

Arthropods use the same plan; their body follows from more contacts.

## What goes
Once a body runs on the plan: the height averaging and sinking of the hips and the slope feed-forward in
`upright-walk.ts`, the lowering of footholds in `footwork.ts`, the hip limit and toe lift in `upright-pose.ts`, the
keep-toes-clear step in `step-planner.ts`.

## Stages
Each ends in something to see on the [test course](LOCOMOTION_TEST.md) and keeps the tests of
`src/world/humanoid-course.test.ts` as the measure.

| # | Stage | Done when | Trial |
|---|---|---|---|
| 1 | Plan footholds, drawn in the debug view only | they lie on treads, not on edges, walking and running | humanoid |
| 2 | Feet follow the plan | no foot lands elsewhere than planned on steady input | humanoid |
| 3 | Body path from the plan; old hip corrections removed | stairs, ramps, rough ground without shaking or falling | humanoid |
| 4 | Solver with limits for trunk and legs; pose corrections removed | no joint out of range, feet on their footholds | humanoid |
| 5 | Four paws, then arthropods | the same checks for each | tiger, wolf spider |
| 6 | Obstacles: stepping up and mantling as planned contacts ([CLIMBING.md](CLIMBING.md)) | every height of the test station | humanoid |

## Risks
The feel of walking changes and must be judged by eye. Planning costs time per tick and has to be measured with many
bodies. Quick steering changes make a plan stale; near steps must stay, far ones give way.

## State
Stage 1 built: `src/core/footstep-plan.ts`, drawn in the debug view of the humanoid (`src/render/footstep-view.ts`).
Predicts from speed and turning; the feet do not follow it yet.

The gecko steps as planned too, on floors (`src/core/skeleton/walk.ts`); tiger and chimpanzee not yet.

## Open
- How far ahead is planned, and what counts as a valid foothold: tried out in stage 1, values in the motion data.
