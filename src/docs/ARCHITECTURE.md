# Architecture

## Approach
**Procedural kinematic animation on a node skeleton.** Not physical joints with motors.

| Option | Speed and agility | Walls, ceilings, jumps | Effort | Choice |
|---|---|---|---|---|
| Kinematic nodes + leg solver + Rapier queries | limited only by settings | direct | low | **yes** |
| Rapier joints with motors | slow or unstable at many legs | needs balance control | high | no |

Rapier provides the world (colliders), ray casts for footholds and ray casts and point
projection to keep the body out of geometry.

## The five steps per tick
1. **Path:** input gives a wanted velocity along the current surface. The lead body node moves, checked against the world.
   The following body nodes trail it at their spacing, within their bend limits.
2. **Footholds:** each leg has a rest point. Predicted ahead by the velocity, it is cast onto the surface.
   Several rays (down, forward, curled back under) find walls, steps and outer edges.
3. **Gait:** decides which feet may swing. Planted feet stay fixed in the world; a swinging foot arcs to its foothold.
   Pattern and rhythm are creature settings and adapt to speed.
4. **Body pose:** height and orientation come from the positions and surface directions of the planted feet, smoothed.
   This is what makes walls and ceilings work: "up" is the surface normal, not the world axis.
5. **Legs:** each leg chain is solved from hip to foot inside its joint ranges.

On walls and ceilings the move input is carried along by a control frame that turns with the surface, so a held key
keeps going the same way. Surface queries are in `core/surface.ts`.

Body nodes are rigid, or bending: a bending node follows the trail of the lead node within its bend limit
(`core/body-chain.ts`). The first leg pairs steer orientation and height.

## Modes
| Mode | Meaning | Leaves when |
|---|---|---|
| `attached` | holds the surface, gravity does not apply | jump, let go, or no surface near the body |
| `airborne` | ballistic flight, legs posed, body turns toward the landing surface | a foothold is reached |

Holding the jump key charges power: the body crouches while the feet stay planted, and release takes off. Legs in the
air follow the keyframes in `core/jump-pose.ts`; a landing is absorbed by a short dip.

A jump solves the ballistic arc to the aimed point before take-off and checks it against the world (`core/jump.ts`).
A fall without a jump keeps the velocity, turns the feet down and grabs the first surface it meets.

## Folders
| Folder | May import | Contents |
|---|---|---|
| `src/shared/` | only `shared/` | creature data types, presets, constants |
| `src/core/` | `shared/`, three.js math, Rapier | skeleton, gait, footholds, leg solver, jump |
| `src/render/` | `shared/`, three.js | meshes from creature data, aim marker, camera and light |
| `src/app/` | everything | input, panels, i18n |
| `src/world/` | `shared/`, three.js, Rapier | adopted terrain (`suspension/`), its wiring, obstacle course, test floor |

`src/core/` is the part another game copies. Its single entry point offers: create a creature from data,
update it with input and time step, jump, read node poses, and shift it when the world moves its origin. It owns no
resources to dispose.

## Time and threads
Fixed simulation step with interpolation for drawing, on the main thread. The core holds no DOM or scene access,
so moving it into a worker later stays possible.

## Terrain
Adopted from `suspension`, following its `src/docs/INTEGRATION_TERRAIN.md`. Copied files stay unchanged so they can
be updated from there; they live in `src/world/suspension/`, and `src/world/terrain.ts` is the only place that wires
them in. The creature also sees obstacles, because both are ordinary Rapier colliders. When the floating origin shifts,
colliders, creature (`shift`), camera and course move together. The terrain is built on the main thread and in tile
workers; the unit tests that need only level ground use `src/world/test-floor.ts`.

## Testing
Headless, with a real Rapier world: leg solver keeps limits and reaches targets, planted feet do not move, gait never
lifts too many feet, no tunneling at top speed, each obstacle of the course is crossed, jumps land on target, editing always yields a
buildable definition, creatures run over the terrain.
