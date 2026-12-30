# Architecture

> The human's own walking code (`upright-*.ts`) is gone; where this names it, read git history. Today's movement:
> [VERTEBRATES.md](VERTEBRATES.md).

Purpose: how the built code works: layers, a tick, folders. Read before changing the structure. Status: **describes what
is built**; what changes is planned in [UNIFICATION.md](UNIFICATION.md).

## Approach
**Procedural kinematic animation on a node skeleton.** Walking does not use physical joints with motors; only a limp
body getting up does.

| Option | Speed and agility | Walls, ceilings, jumps | Effort | Choice |
|---|---|---|---|---|
| Kinematic nodes + leg solver + Rapier queries | limited only by settings | direct | low | **yes** |
| Rapier joints with motors | slow or unstable at many legs | needs balance control | high | no |

Rapier provides the world (colliders), ray casts for footholds and ray casts and point
projection to keep the body out of geometry.

## The five steps per tick
While attached; before them the standing feet are checked for contact.

1. **Path:** input gives a wanted velocity along the current surface. The lead body node moves, checked against the world.
   The following body nodes trail it at their spacing, within their bend limits.
2. **Footholds:** each leg has a rest point. Predicted ahead by the velocity, it is cast onto the surface.
   Several rays (down, forward, curled back under) find walls, steps and outer edges.
3. **Gait:** decides which feet may swing. Planted feet stay fixed in the world; a swinging foot arcs to its foothold, leaving
   the ground and coming down onto it at no speed.
   Pattern and rhythm are creature settings and adapt to speed.
4. **Body pose:** height and orientation come from the positions and surface directions of the planted feet, smoothed.
   This is what makes walls and ceilings work: "up" is the surface normal, not the world axis.
5. **Legs:** each leg chain is solved from hip to foot inside its joint ranges.

A standing creature settles with a few steps and then rests: no more steps and no change of pose until it moves or a foot
loses its ground. Late in a swing a foot keeps the surface it is heading for. A foothold that moves is followed at a limited speed; a
foot that has not arrived when its swing is over finishes it first.

On walls and ceilings the move input is carried along by a control frame that turns with the surface, so a held key
keeps going the same way. Surface queries are in `core/surface.ts`.

`core/perception.ts` answers what a creature senses each tick: contact of every foot, distance to the closest surface,
the first obstruction ahead and, in the air, the impact to come. A standing foot that loses contact lets go. The
obstruction ahead is reported only; the movement does not use it yet. The demo draws all of it in a debug view.

Body nodes are rigid, or bending: a bending node follows the trail of the lead node within its bend limit
(`core/body-chain.ts`). The first leg pairs steer orientation and height.

Appendages are not solved and do not probe: they hold the rest pose of their joints and sway around it
(`core/appendage.ts`).

## Skeleton animals
The steps above are the creature core, which carries a creature as one point. Vertebrates are long against what they
walk over and have their own movement on a skeleton (`core/skeleton/`, `shared/skeleton/`), sharing surface queries, gait timing and jump
paths with the core. It draws each frame as long as the frame lasts, in equal steps. See
[SKELETON_ANIMALS.md](SKELETON_ANIMALS.md).

The demo drives both through one interface (`app/actor.ts`): input, jumping, going limp, debug view and origin shift.

Every skeleton animal moves as a walker (`core/skeleton/walker.ts`), built in `app/animal-walkers.ts`; what else sets an
animal apart on the stage is in `app/animal-kinds.ts`.

## View modes, facing the view, ducking
The demo's cameras are in `app/game-camera.ts`; the view mode itself needs none of the movement but
`MoveInput.isFacingView`. With it set:

- The humanoid keeps facing the view and goes any way from there, running only ahead (not built in today's movement;
  the footwork gets the travel direction and keeps the feet on their sides).
- Creatures turn to the view and move any way, sideways walkers too (`core/creature/steering.ts`).
- Animals on a skeleton turn toward where they are sent, back off what lies behind them and turn on the spot after the
  view (`core/skeleton/walk.ts`, `core/skeleton/body-path.ts`). On walls they do not back.

Ducking (`core/duck.ts`) is shared by all who walk: the body goes down on its own legs, ahead of it and over it rays
look for what it only gets under ducked, and it stays down while something covers it. The humanoid's own look ahead is
in `core/skeleton/upright-ahead.ts`. Values are in each one's motion data.

## Shared by all movement
| What | Where |
|---|---|
| angles, damping, steps toward a goal, world up and radians per degree | `core/math.ts` |
| the circle function of all idle motion | `core/idle-wave.ts` |
| move input, steering on any surface | `core/move-input.ts`, `core/control-frame.ts` |
| what counts as ground, ray casts | `core/surface.ts` |
| jump paths, the held jump key, hard impacts | `core/jump.ts`, `core/charge.ts`, `core/impact.ts` |
| absorbing a landing | `core/absorber.ts` |
| getting up, taking over | `core/get-up.ts`, `core/takeover.ts` |

Standing, a skeleton animal breathes and looks around or at the pointer (`core/skeleton/idle.ts`); a creature of the kit
breathes with its free rear, else with its whole body on its planted legs (`core/creature/breathing.ts`) and looks with its eye stalks or turns as a whole. The base of all idle motion is one circle function
(`core/idle-wave.ts`).

Walking, looking ahead, jumping, climbing and getting up still differ by body plan; [UNIFICATION.md](UNIFICATION.md) says
how they become one. IK and body description are shared already.

## Modes
| Mode | Meaning | Leaves when |
|---|---|---|
| `attached` | holds the surface, gravity does not apply | jump, take-off, let go, or no surface near the body |
| `airborne` | ballistic jump path or fall, legs posed, then reaching for the ground | the body is a stance height from the surface ahead |
| `flying` | on wings, hovers without input, slides along surfaces | landing, or let go |

While sprinting, stride and step height grow with the speed, and take-off is stronger.

Holding the jump key charges power and crouches the body. A standing creature keeps its feet planted and turns toward
the aim; a walking one walks on, faces where it walks (unless it faces the view) and turns during the jump. Release takes off, and the run-up adds
to the jump. Legs in the air are moved by the step planner (`core/step-planner.ts`).

A jump solves the ballistic arc to the aimed point before take-off and checks it against the world (`core/jump.ts`); a
target where too few legs would find a foothold is refused. A fall keeps the velocity and turns the feet down.

Landing is the same for both. Shortly before touch down every leg picks its own foothold around the spot to come and
reaches for it, the leading legs first, while the body turns to the surface. After touch down the body dips according
to the impact, and the speed along the surface carries on while the move input is held. Geometry that appears in the
path of a jump turns it into a fall. Bending body nodes do not touch down with the head: they are lowered one after
another, their legs riding on them until they are down.

## Body description and IK
`core/limb.ts` describes every body the same way: segments, trunk, limbs with mount, length, side and front or hind.
`core/creature-ragdoll.ts` builds it for creature definitions, `core/skeleton/limb-body.ts` for skeletons. `core/ik.ts`
is the one IK core: a chain of joint axes within ranges, used by the walking legs of creatures (`core/leg-solver.ts`)
and by the living legs and arms of skeletons
(`core/skeleton/living-limbs.ts`). Those start from the bend their pole asks for and stay in their living ranges, which
the skeleton definition gives where they go beyond the ragdoll ones. `core/skeleton/limb-range.test.ts` checks that
the drawn limbs stay inside those ranges.

## Ragdoll and getting up
A creature goes limp by key or after a hard impact. `core/ragdoll.ts` knows no creature: it takes segments, their poses
and joint ranges, builds Rapier bodies from them and steps the world itself. It turns back a joint that gives way under
the weight, unless its muscles work. Its parts do not collide with each other, except legs and body of a creature's. `core/creature-ragdoll.ts` makes these segments from a creature and
writes the result back into its pose; while limp the host updates the ragdoll instead of the creature.

Every body gets up by one rule: the joints have motors (`drive` in `core/ragdoll.ts`), so it turns over only by what it
pushes against (`core/get-up.ts`), and once its belly points down the walking code raises it on planted limbs
(`core/takeover.ts`). See [GETTING_UP.md](GETTING_UP.md).

## Wings
`core/wings.ts` opens, beats and folds wings in the space of the part that carries them, so it does not depend on the
skeleton. It also times pumping and the wing cases, and unfolds folded joints one after another. A creature opens them in its flight preparation: charging past full power. It takes off when that is complete; an earlier release is a normal jump. `core/flying.ts` moves the
flying body toward the wanted direction and knows nothing of the skeleton. Its definition says whether it
turns to where it flies or faces where the view looks, and whether it glides: the wings then rest. Flying into a surface
lands on it. `app/browser-controls.ts` keeps the browser from acting on keys while the demo is played.

A landing from flight follows `core/approach.ts`, a path with a known time left that ends along the surface normal. The
jump's footholds, reaching, touch down and absorbing are timed by it. A move key pressed on the way or geometry in the
path breaks it off.
`render/creature/wing-visual.ts` draws the membrane and, at full beat, a blur fan instead of single strokes.

## Folders
| Folder | May import | Contents |
|---|---|---|
| `src/shared/` | only `shared/` | creature data types, presets, constants |
| `src/core/` | `shared/`, three.js math, Rapier | the creature (`creature.ts`, parts in `creature/`), skeleton, gait, footholds, perception, leg solver, jump, wings, flying, ragdoll, getting up |
| `src/render/creature/` | `shared/`, `core/`, three.js | meshes and materials from creature data; another game copies it with the kit, a test enforces the imports |
| `src/render/` | `shared/`, three.js | aim marker, debug view, camera, sun and shadows, scenery |
| `src/app/` | everything | input, browser controls, panels, i18n |
| `src/sky/` | three.js | sky, clouds, sun rays, god rays |
| `src/world/` | `shared/`, three.js, Rapier | adopted terrain (`suspension/`), its wiring, obstacle course, test floor |

`src/core/`, `src/shared/` and `src/render/creature/` are the parts another game copies; the host passes the sun direction to the drawing, and optionally one instance pool for several creatures. Its single entry point offers: create a creature from data,
update it with input and time step, jump, read node poses and perception, and shift it when the world moves its origin. It owns no
resources to dispose; a ragdoll owns bodies in the world and is disposed.

## Time and threads
The creature core runs a fixed simulation step with interpolation for drawing, on the main thread. The core holds no DOM or scene access,
so moving it into a worker later stays possible.

## Terrain
Adopted from `suspension`, following its `src/docs/INTEGRATION_TERRAIN.md`. Copied files stay unchanged so they can
be updated from there; they live in `src/world/suspension/`, and `src/world/terrain.ts` is the only place that wires
them in. The creature also sees obstacles, because both are ordinary Rapier colliders. When the floating origin shifts,
colliders, creature (`shift`), camera and course move together. The terrain is built on the main thread and in tile
workers; the unit tests that need only level ground use `src/world/test-floor.ts`.

## Testing
Headless, with a real Rapier world: leg solver keeps limits and reaches targets, planted feet do not move, gait never
lifts too many feet, no tunneling at top speed, each obstacle of the course is crossed, jumps land on target without snapping, standing creatures come to rest,
sprinting is faster and stays outside geometry, winged creatures take off, fly without tunneling and land on floor,
walls and ceilings, editing always yields a
buildable definition, creatures run over the terrain.
