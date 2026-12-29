# Plan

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
Built for every creature and skeleton animal (M15, M16; approach in [ARCHITECTURE.md](ARCHITECTURE.md#ragdoll-and-getting-up)).
Left open:
- Getting up is blended between poses: hands and feet do not really bear it and can slide or dip into the ground.
- The parts of an animal's ragdoll pass through each other; a creature's legs and body do not, its hips excepted.
- A ragdoll steps the physics world itself, so breaking wood that moves at the same time runs too fast.
- The ragdoll tests are heavy and can time out on a busy machine.

## Getting up by its own strength
The next approach, position based and for all body plans, is designed in [GETTING_UP.md](GETTING_UP.md) and being built step by step.
Rule: a creature that lies limp gets up by pushing against what is there. No pose is blended through colliders, nothing
moves it from outside, it is never put somewhere else. Applies to every creature, skeleton animal and humanoid.

Steps per body plan: turn over from the back (by the posture, starting over when stuck), gather the legs, push up, hand over to
the movement where it stands. A step that fails leaves it limp, to try again.

| # | Milestone | State |
|---|---|---|
| 21 | Wolf spider turns over (`core/roll-over.ts`) | works from part of the starts, see the test |
| 22 ✓ | Wolf spider stands up (`core/stand-up.ts`) and hands over | checked on flat ground only; a short blend is left at the hand-over |
| 23 | Other arthropods | open |
| 24 | Tiger and gecko | open |
| 25 | Humanoid and chimpanzee, balance on two legs is the risk | open |
| 26 | Remove the blended getting up (`rise.ts` and its key poses) | open |

Until milestone 26, those without their own movements still get up by the old blend, which ignores colliders.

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
Planned, not built. Concerns all creatures: insects, animals and NPCs. The motion belongs to this kit, the decision
to the game (first one: Swarmfront).

Attacking is optional; many creatures never attack.

| Level | Meaning | Where |
|---|---|---|
| Can | Which attacks the body has, possibly none | Creature definition (kit) |
| Wants | Temperament: peaceful, shy, defensive, aggressive | Game, may differ per level |
| Does | What it is doing right now | Game |

### Without attacking
| Behavior | Insects, animals | NPCs, humanoids |
|---|---|---|
| Rest | stand, lie, sit on a wall | stand, sit, lean |
| Idle | groom, move antennae, look around | shift weight, look around, check gear |
| On the move | roam, search for food, eat, drink | patrol, fetch something |
| Together | follow in a swarm or pack | follow, talk, gesture |
| React | pause, threaten, flee | look, warn, take cover |

Walking, running and flying exist, so roaming and fleeing only need control in the game. New are mostly the motions
in place; proposal: build them before the attacks.

### Attacks

| Kit (here) | Game (Swarmfront) |
|---|---|
| Attack motion: wind-up, strike, recovery | Which creature attacks whom, and when |
| Aiming at a given point, also a moving one | AI and cooldowns |
| Reporting the phases and where the striking part is | Hit test, damage, knockback |

Requirements from Swarmfront:
- The target is passed in; it may be any soldier, not one fixed player.
- Coop with a host: the host decides and tests the hit, the others replay the motion. An attack is described by
  little data (kind, target, start time).
- Attacks work from walls and ceilings too.
- Cheap enough for many creatures at once.

Order:
1. Build the spider into the game without attacks.
2. Plan the interface here (behaviors and attacks) and build one attack, the crab's pincer snap; the jumping bite, other attacks and
   animals follow.
3. Add AI, hits and damage in the game.

The pincer comes first because it exists already and needs no jump, so aiming can be checked on its own.

Every attack runs the same way; only the striking part differs (jaws, pincer, sting, chelicerae).

| Phase | What happens |
|---|---|
| Turn | The body turns to the target and comes closer if it is out of reach |
| Wind up | Lean back, open jaws or pincer; the target is still tracked |
| Strike | The target point freezes shortly before, so it can be dodged; the tip is led there by the leg solver's kind of joint calculation (IK); out of reach it snaps at nothing |
| Recover | Back to the base pose |

Testing:
- Demo: the mouse places a visible target, a key starts the attack (key to be chosen); slow motion and a moving target.
- Vitest: the tip reaches the target, phases come in order, out of reach misses, works on walls and ceilings.

Open:
- Reaction time the player gets, and whether an attack can be interrupted.
- Damage and death (open in the game concept).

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
- The body node is kept out of geometry; legs and the rest of the body can clip corners.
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
- Should creatures later be hit or pushed by physics objects (e.g. a ragdoll on death)?

## Versions
- TypeScript is held at the newest major the linter tooling supports (see `package.json`); raise it when possible.
