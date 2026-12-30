# Requirements

Purpose: what the kit must do and when it is done; the home of all requirements. Read before any change. Status:
**binding**. How far movement meets M17 to M27: [UNIFICATION.md](UNIFICATION.md).

## Goal
Creatures that are genuinely fast and agile, unlike typical walking robots. References for the feel:
- **House centipede** (Scutigera coleoptrata) and **Mediterranean banded centipede** (Scolopendra cingulata): speed, many legs, flexible body.
- **Jumping spiders** (Salticidae, e.g. the zebra spider): instant leg extension, jumps of many body lengths, precise landing.

## Movement
| ID | Requirement | Done when |
|---|---|---|
| M1 | Fast running | Top speed is many body lengths per second; planted feet do not slide |
| M2 | Instant response | Start, stop and turn react without noticeable lag |
| M3 | Terrain | Runs over rough and steep ground without sinking in or floating |
| M4 | Obstacles | Scrambles over logs, rocks, steps and gaps without stopping |
| M5 | Walls | Moves from ground to wall and back, inner and outer edges |
| M6 | Ceilings | Walks upside down and passes wall-ceiling edges |
| M7 | Jumping | Jumps to an aimed target, including onto walls and ceilings, and lands on its feet; power builds while charging, with a full animation |
| M8 | Falling | Loses grip when there is nothing to hold, falls, recovers on landing |
| M9 | No tunneling | Never passes through geometry, at any speed |
| M10 | Sprint | A held key raises speed, step length and jump strength |
| M11 | Jumping on the move | Charges and jumps while walking; the run-up adds to the jump |
| M12 | Landing | Feet reach for the ground before touch down, the body absorbs the impact, no snapping |
| M13 | Perception | Knows each tick what its feet touch, what lies ahead and where it will hit |
| M14 | Resting | A standing creature comes to rest, also on obstacles |
| M15 | Going limp | Falls as a ragdoll out of its motion without jerking, joints in their ranges |
| M16 | Getting up | Gets from lying back to standing without jumping |
| M17 | No fake animation | No movement is blended between poses; only the creature's own legs and body move it. Walking is computed with planted feet (M20), not physically simulated; falling, lying and getting up happen in the physics world |
| M18 | Behavior by position | On its belly it stands up; only on its back it turns over first; the same for every animal, the crab included |
| M19 | Mass and rotation | Every move out of an awkward lie takes the center of mass and the rotation of the body into account |
| M20 | Planted feet | A foot that touched down stays on that spot while the body moves past it; then it lifts, swings ahead and plants again. Neighboring legs never lift at once, legs do not cross or tangle, and the pace of the steps rises with the speed |
| M21 | One movement system | Walking, terrain sensing, looking ahead, jumping and landing are one system for every animal, with no solution of its own per animal |
| M22 | Hands of humans | Only humans carry crates and hold weapons and objects, with one hand or both: an extension on top of the one movement system, not a movement system of its own |
| M23 | No penetration, ever | No part of any body (trunk, head, limbs, tail, appendages, carried objects) enters the world or another body, in any state, posture or transition. Contact is a property of the body itself, checked every tick for every part, not something a state has to remember. A state may only ask for a movement; the body carries out as much of it as the world allows. |
| M24 | One body and one IK | Every animal and the humanoid is described by one body description and solved by one IK; a body differs by data, never by a path of its own |
| M25 | Righting and landing on the feet | Every animal and the humanoid, spiders and humans as much as cats, tries while it falls or jumps to come down on its feet. It turns only by what its body can do in the air (moving limbs, tail, spine); its orientation is never set or blended. What it cannot turn in the time it has stays unturned |
| M26 | A landing fails only by a hard impact | It lands on its feet unless the impact is harder than its legs can take; only then it tumbles and goes limp (M15). The same rule for jumps and falls |
| M27 | Push off out of the gait | A jump while walking or running starts out of the running steps, without stopping or a separate preparation: the limbs that are planted, or plant next, push. One leg or more, as the gait offers it; both or all from a stand |
| M28 | Scorpion tails by the one tail system | The tail of every scorpion is built and moved as the tails of the skeleton animals are (spine chain, see [vocabulary.md](vocabulary.md)): with colliders and aware of what is around it in every state; no tail code of its own. |

## Creatures
| ID | Requirement | Done when |
|---|---|---|
| C1 | Choosable leg segments | Segment count and lengths per leg are settings |
| C2 | Choosable joint ranges | Each joint has its own limits, and the pose never leaves them |
| C3 | Choosable leg count | Leg pairs per body node are settings |
| C4 | Multi-part body | Any number of body segments, bending along the path (centipedes) |
| C5 | Default creatures | Selectable in a dropdown, editable, see [CREATURE_DEFINITION.md](CREATURE_DEFINITION.md) |
| C6 | Live editing | A changed setting rebuilds the creature without reload |
| C7 | Front and hind limbs | Every creature knows which walking limbs are front (arms) and which hind: the front half of the leg pairs, rounded up (`core/limb.ts`) |

## Flight
See [FLIGHT.md](FLIGHT.md); what is still planned is named there.

| ID | Requirement | Done when |
|---|---|---|
| F1 | Wings from data | Wing pairs are settings; folded, spreading and beating are drawn without flicker |
| F2 | Take-off | Charging the jump past full power prepares it; starts from ground, wall or ceiling |
| F3 | Flying | Hovers and flies in any direction, climbing and sinking by key, without passing through geometry |
| F4 | Landing from flight | Lands on its feet on ground, walls and ceilings, without snapping |
| F5 | Character | Each winged preset flies recognisably differently |

## World
| ID | Requirement |
|---|---|
| W1 | Terrain is adopted from `suspension` (generator, LOD visuals, ground colliders, floating origin), not rebuilt |
| W2 | An obstacle course covering M3 to M7: logs, rocks, steps, gap, wall, overhang, ceiling, tunnel, pillar |
| W3 | Any Rapier collider counts as walkable; no special markup needed |

## Integration
| ID | Requirement |
|---|---|
| I1 | As simple as `suspension`: copy the folders, one public entry point, a few calls per frame |
| I2 | The kit does not know the terrain; it only queries the Rapier world |
| I3 | Core logic is independent of rendering and testable headless |
| I4 | Latest three.js (WebGPU) and latest Rapier (SIMD build) |

## Controls (demo)
Keyboard moves relative to the camera, holding a key charges a jump and releasing it jumps to the aimed point; a winged
creature that keeps holding takes off, then climbs and sinks by key and lands where it is flown to; further keys sprint, let go of the surface and show
the debug view; looking on, the mouse orbits and zooms, dropdown selects the
creature. One key makes every walker duck and stand up again; ducked it goes slower and gets under low things.
One key changes the view mode: looking on as above, third person or first person. In the last two the mouse turns the
view, the pointer is locked, moves are relative to the view and whoever is played faces it; aim and shots go to the
middle of the screen. For testing, one key lets the body go limp and get up, another lays any animal or the humanoid on its back. Browser shortcuts are blocked while playing, as far as a page may. Bindings: see the keyboard module.

## Non-goals (first version)
- No motor-driven walking; physical joints and motors only in a limp body and its getting up
- No aerodynamic simulation
- No creatures pushing or being pushed by dynamic bodies
- No autonomous AI or pathfinding
- No skinned or modeled meshes, only simple geometry built from the data
- No sound

## Quality
Project rules: see [CLAUDE.md](../../CLAUDE.md). UI texts in English and German. The build runs the tests.
- The shared built-in measurements and benchmark of the guidelines give quick figures without improvising.
- When the GPU is lost, the page says so with the reason and offers a reload; Swarmfront does the same.
