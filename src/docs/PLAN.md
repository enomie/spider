# Plan

Purpose: milestones of the kit, assumptions, known limits and open questions. Read to see what is built. Status: **plan and
record**. The one movement system is planned in [UNIFICATION.md](UNIFICATION.md).

## Milestones
Each one ends runnable and tested.

| # | Milestone | Covers |
|---|---|---|
| 1 ✓ | Project setup (Vite, TypeScript, Vitest, scripts, i18n), flat test floor, one spider standing from data | C1–C3 |
| 2 ✓ | Fast running with gait, footholds and leg solver | M1, M2 |
| 3 ✓ | Obstacles, walls, ceilings, edges | M3–M6, M9 |
| 4 ✓ | Jumping and falling | M7, M8 |
| 5 ✓ | Multi-part body and centipede presets | C4, C5 |
| 6 ✓ | Editor panel | C6 |
| 7 ✓ | Terrain from `suspension` and full obstacle course | W1–W3 |

Milestone 3 carries the most risk (edge transitions); it comes before anything that builds on it.

## Ragdoll and getting up
Ragdoll and getting up are built for every creature and skeleton animal (M15, M16; see
[ARCHITECTURE.md](ARCHITECTURE.md#ragdoll-and-getting-up)). Design and what is open: [GETTING_UP.md](GETTING_UP.md).

Left open:
- The parts of an animal's ragdoll pass through each other; a creature's legs and body do not, its hips excepted.
- A ragdoll steps the physics world itself, so breaking wood that moves at the same time runs too fast.
- The ragdoll tests are heavy and can time out on a busy machine.

## One movement system
Stages, state and open points: [UNIFICATION.md](UNIFICATION.md). Milestone numbers 21 to 26 (getting up) are now the
steps in [GETTING_UP.md](GETTING_UP.md).

## Ants and crab
Ants are mostly data; the crab needed a change in the core.

| # | Milestone | Covers |
|---|---|---|
| 8 ✓ | Ant presets: worker and soldier | head, thorax, narrow waist and gaster as rigid body nodes; three leg pairs on the thorax with a tripod gait; elbowed antennae, mandibles; eyes at the sides of the head |
| 9 ✓ | Sideways walking | a movement setting for the angle between heading and travel; the crab keeps the side that needs the smaller turn; edge handling and leading legs follow the travel direction instead of the heading |
| 10 ✓ | Crab preset | one wide flat body node, four walking leg pairs, two pincers (one larger), eyes on stalks |

Per preset: definition in its own file under `src/shared/` (like `centipedes.ts`), UI names in both locales, a test
for running, climbing and footfall written first.

| Piece | Reused | New |
|---|---|---|
| Antennae, pincers, eyes, skins, markings | as they are | |
| Mandibles | drawing of the forcipule | own tip and vocabulary term |
| Eye stalks | appendage chain | eye at the end of an appendage |
| Sideways walking | turning and gait | the travel angle (milestone 9, highest risk) |

Assumptions: the crab is a shore crab that walks and climbs like the others and hardly jumps; ants are drawn about as
large as the spiders, not to scale; one creature at a time (a colony depends on the swarm question below).

## Metal spider
| # | Milestone | Covers |
|---|---|---|
| 11 ✓ | Metal spider preset | dome and pod body shapes, enamel and metal skins, seams marking, lenses, gripping arms, foot pads, coupling |

Decisions: an own design, no copy of an existing figure; glossy lacquer rather than cel shading; no wheels; no rings,
pistons or other machine parts that a spider does not have. The gripping fingers stay.

## SciFi bugs
Invented bugs in desert war colors, next to the existing presets, in `src/shared/scifi-bugs.ts`.

| # | Milestone | Covers |
|---|---|---|
| 12 ✓ | Warrior | crest body shape, blade arms, mottled hard armor |
| 13 ✓ | Scorpion and harvestman variants | mostly colors; armor instead of translucency |
| 14 ✓ | Tanker | much larger, six legs, rough domed armor, faceted glass eyes |
| 15 ✓ | Mantis | about as large as the warrior; raised thorax (change in the core), folded catching arms |

## Flight
Wings and flying. Design: [FLIGHT.md](FLIGHT.md).

| # | Milestone | Covers |
|---|---|---|
| 16 ✓ | Wings and winged ant | flight preparation, wing definition, folded and spread, wingbeat and blur fan; standing and walking stay as they are |
| 17 ✓ | Flying | mode `flying`: take-off by holding the jump key, hover, cruise, steering by move, jump and sink keys, keeping out of geometry |
| 18 ✓ | Landing from flight | approach path, braking, where it is flown to, onto ground, walls and ceilings, abort; wings fold ([FLIGHT.md](FLIGHT.md#landing)) |
| 19 ✓ | Dragonfly | independent wing pairs, gliding, flying backwards, perching |
| 20 ✓ | Cockchafer | wing cases, unfolding hind wings, pumping before take-off |

Decided: take-off grows out of the charged jump, height by keys, landing where flown to ([FLIGHT.md](FLIGHT.md#controls)).

Assumptions: the player flies the creature directly; wings are
not physical and do not collide with the world beyond keeping out of surfaces; no sound.

Open:
- Can wings be shot off, as legs can?
- Do winged ants shed their wings?

## Behavior and attacks
Planned, not built. Planning, open decisions and order: [BEHAVIOR.md](BEHAVIOR.md).

## Assumptions (change if wrong)
| Topic | Assumption |
|---|---|
| Control | The player steers one creature directly |
| Terrain | Reused from `suspension`; better obstacles are built here |
| Simulation | Kinematic animation, main thread |
| Look | Simple geometry, no modeled meshes |
| Obstacle course | Stands on the calm spawn area of the terrain (`src/world/obstacle-course.ts`) |
| UI language | English and German |

## Known limits
- On obstacles a planted leg sometimes cannot reach its foothold (joint ranges, footholds close to the body); it
  stops short until the next step.
- The body node is kept out of geometry; legs and the rest of the body can clip corners. M23 forbids this; see stage 3 of
  [UNIFICATION.md](UNIFICATION.md#stages).
- A leg that finds no surface follows the body. The creature falls only when the body is far from every surface or
  lets go.
- A jump cannot be steered once started.
- In flight only the body node keeps clear; wings and legs can clip corners and ceilings.
- The approach is one curve; it goes around nothing.
- Some browser and system shortcuts cannot be blocked, mostly outside fullscreen.
- Centipedes orient by their first leg pairs only; rear legs and body nodes can clip corners.
- The look ahead is sensed but does not steer the movement; it checks one line, not the width of the body.
- A foot feels touch only, no load.
- Bending bodies set their rear nodes down at once when landing.
- Appendages can reach into geometry and cannot be edited in the panel.
- Edits in the panel are not saved; a reload or another preset drops them.

## Open questions
- Should several creatures run at once (swarm)? This affects the budget for ray casts.
- Should creatures later be hit or pushed by physics objects?

## Versions
- TypeScript is held at the newest major the linter tooling supports (see `package.json`); raise it when possible.

## Next: backpacks

Noted, not designed and not built.

- Built: the jetpack as a thing of its own in the middle of the back ([SLOTS.md](SLOTS.md)).
- There are several backpacks: the jetpack, an ordinary rucksack, a parachute pack.
- Built for the jetpack: into the hand, dropped, picked up again. The rucksack and the parachute pack are there too; a parachute does
  not open.
- Next, noted only: while falling, Space opens the parachute, and Space closes it again.
- Four slots ([SLOTS.md](SLOTS.md)), each with its key's number: 1 the pistol on the thigh, 2 a weapon on the back
  right, 3 a weapon on the back left, 4 the backpack in the middle of the back. Either back weapon fits
  either back slot; keys 1 to 4 go by slot.
