# Flight

Design for wings and flying. **Built: wings, the winged ant, the flight preparation and flying; landing from flight is planned.** Milestones: [PLAN.md](PLAN.md); requirements:
[REQUIREMENTS.md](REQUIREMENTS.md). What gets built moves to [ARCHITECTURE.md](ARCHITECTURE.md) and
[CREATURE_DEFINITION.md](CREATURE_DEFINITION.md).

## Approach
Kinematic like the rest of the kit: no aerodynamics. A flying creature follows the move input in three dimensions,
with acceleration and turn limits from its definition, checked against the world. Wings show the motion, they do not
cause it. Everything lives in the shared kit, so any preset can be given wings.

The flight logic (modes, approach path, controls) does not depend on the body it moves, so that other skeletons, such as
the [tiger system](../animals/PLAN.md) and later a winged horse, can use it. Feathered wings with bones are not part of
this design.

Order: insect flight comes before the tiger.

## Wings in the definition
| Part | What it describes |
|---|---|
| Wing | mounted on a body node, mirrored; a chain of joints along the leading edge; outline and veins of the membrane |
| Poses | joint angles when folded, spread and at both ends of a wingbeat |
| Wingbeat | rate, stroke angle, phase against the other wing pair |
| Coupling | a hind wing that follows the fore wing as one surface |
| Wing case | hard cover on a body node that opens before the wing under it unfolds |

Wings reuse the chain and joint types of appendages. They do not probe and are not walked on.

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
| keep holding at full power | flight preparation: wings open and start to whir |
| release after the preparation | push off and fly on |
| move keys while flying | steer; flatter than the start view climbs, steeper sinks |
| let go key while flying | stop flying and fall (until landing from flight is built) |
| aim and press the jump key while flying | fly to that spot and land there |

Creatures without wings jump as before. The preparation sets the character: long for the cockchafer, short for the
winged ant, almost none for the dragonfly.

## Modes
A third mode `flying` next to `attached` and `airborne`.

| Step | From → to | What happens |
|---|---|---|
| take-off | attached → flying | flight preparation while charging, then the push off of the jump |
| flying | | hover and cruise, legs held in the flight pose of the preset |
| landing | flying → attached | the existing landing: reach for footholds, touch down, absorb; then wings fold |

A creature that cannot fly on (let go, too few wings) becomes `airborne` and falls.

## Landing
The jump's landing cannot be used as it is: it times everything by the fall (`core/creature.ts`), and a flying creature
does not fall. Reused are the search for footholds, the legs reaching out, touch down and absorb. New is the
**approach**, a path to the spot with a known time left, which those steps are timed by.

| Stage | What happens |
|---|---|
| choose | jump key on an aimed spot; refused, with the creature hovering on, if too few legs find a foothold, it cannot hold that surface or no clear way leads there |
| approach | fly toward a point in front of the surface, then straight onto it along its normal |
| brake | slow down to a gentle touch down; a hard landing is the exception (cockchafer) |
| turn | body turns belly to the surface; onto a ceiling the front legs catch first and the body swings up |
| reach | feet leave the flight pose for their footholds, leading legs first |
| touch down | holds the surface, absorbs, wingbeat runs down, wings fold |

| Case | Proposal |
|---|---|
| move keys during the approach | abort and hover |
| something gets into the way | hover, no automatic second try |
| jump key with nothing aimed at | land on the ground below |
| flying against a surface unasked | slide along it, no automatic landing |
| too few legs left to stand | lands and lies downed |

## Creatures
| Preset | Special to it |
|---|---|
| Winged ant | two pairs, coupled; folded flat over the gaster; based on the ant preset |
| Dragonfly | two independent pairs out of phase; wings never fold; hovers, glides, flies backwards; legs for perching, hardly walking |
| Cockchafer | wing cases open, hind wings unfold in stages; pumps before take-off; heavy, sluggish flight |

Later candidates: rose chafer (flies with closed wing cases), stag beetle (flies upright), ladybird, wasp, bumblebee,
fly (one pair), butterfly and moth (slow visible beat), locust (jump that turns into flight), wings for mantis and
warrior.
