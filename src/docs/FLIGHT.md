# Flight

Purpose: design of wings, flying and landing; read before changing them. Status: **mostly built**. **Built:** wings, wing cases, flight preparation, flying, landing, the winged ant, the dragonfly and
the cockchafer. Milestones: [PLAN.md](PLAN.md); requirements:
[REQUIREMENTS.md](REQUIREMENTS.md). How the built part works: [ARCHITECTURE.md](ARCHITECTURE.md) and
[CREATURE_DEFINITION.md](CREATURE_DEFINITION.md).

## Approach
Kinematic like the rest of the kit: no aerodynamics. A flying creature follows the move input in three dimensions,
with acceleration and turn limits from its definition, checked against the world. Wings show the motion, they do not
cause it. Everything lives in the shared kit, so any preset can be given wings.

The flight logic (modes, approach path, controls) does not depend on the body it moves, so that other skeletons, such as
the [tiger system](SKELETON_ANIMALS.md) and later a winged horse, can use it. Feathered wings with bones are not part of
this design.

Order: insect flight comes before the tiger.

## Wings in the definition
| Part | What it describes |
|---|---|
| Wing | mounted on a body node, mirrored; a chain of joints along the leading edge; outline and veins of the membrane |
| Poses | joint angles when folded, spread and at both ends of a wingbeat |
| Wingbeat | rate, stroke angle, phase against the other wing pair |
| Coupling | a hind wing that follows the fore wing as one surface |
| Wing case (planned) | hard cover on a body node that opens before the wing under it unfolds |

Wings have poses of their own for the whole wing and its bends. They do not probe and are not walked on.

## Drawing
- A wingbeat is faster than the frame rate and would flicker or seem to stand still. At full rate a blur fan covers the
  stroke; single beats are drawn only while the rate runs up or down.
- Membranes are thin and see-through, with veins, and reuse backlight.

## Controls
Flying grows out of the jump; there is no flying key.

| Input | Result |
|---|---|
| hold the jump key | charges the jump, as now |
| release before the preparation is complete | normal jump |
| keep holding at full power | flight preparation: wings open and whir, then it takes off by itself |
| move keys while flying | steer, level; a preset that holds its heading faces where the camera looks |
| jump key / Ctrl while flying | climb / sink |
| fly into a surface | land on it; along it, slide |
| let go key while flying | stop flying and fall |

Creatures without wings jump as before. The preparation sets the character: short for the winged ant; almost none for
the dragonfly and long for the cockchafer, which pumps with its rear, opens its wing cases and only then unfolds. Closing
runs the other way round.

## Modes
A third mode `flying` next to `attached` and `airborne`.

| Step | From → to | What happens |
|---|---|---|
| take-off | attached → flying | flight preparation while charging, then the push off of the jump |
| flying | | hover and cruise, legs gathered in one flight pose for all (per preset: planned) |
| landing | flying → attached | approach, then reach for footholds, touch down, absorb; wings fold |

A creature that stops flying (let go) becomes `airborne` and falls.

## Landing
The jump's landing cannot be used as it is: it times everything by the fall (`core/creature.ts`), and a flying creature
does not fall. Reused are the search for footholds, the legs reaching out, touch down and absorb. New is the
**approach**, a path to the spot with a known time left, which those steps are timed by.

| Stage | What happens |
|---|---|
| choose | a surface is flown into; refused, with the creature hovering on, if too few legs find a foothold, it cannot hold that surface or no clear way leads there |
| approach | fly toward a point in front of the surface, then straight onto it along its normal |
| brake | slow down to a gentle touch down; a hard landing as the exception (cockchafer) is planned |
| turn | body turns belly to the surface; onto a ceiling the front legs catch first and the body swings up |
| reach | feet leave the flight pose for their footholds, leading legs first |
| touch down | holds the surface, absorbs, wingbeat runs down, wings fold |

| Case | What happens |
|---|---|
| move keys during the approach | abort and hover |
| something gets into the way | hover, no automatic second try |
| flying along a surface | slide along it, no landing |
| too few legs left to stand | lands and lies downed |

## Creatures
| Preset | Special to it |
|---|---|
| Winged ant | two pairs, coupled; folded flat over the gaster; based on the ant preset |
| Dragonfly | two independent pairs out of phase; wings lie flat back at rest; hovers, glides, flies backwards; legs for perching, hardly walking |
| Cockchafer | wing cases open, hind wings unfold in stages; pumps before take-off; heavy, sluggish flight |

Later candidates: rose chafer (flies with closed wing cases), stag beetle (flies upright), ladybird, wasp, bumblebee,
fly (one pair), butterfly and moth (slow visible beat), locust (jump that turns into flight), wings for mantis and
warrior.
