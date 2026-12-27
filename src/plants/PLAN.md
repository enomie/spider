# Plant system

Using it elsewhere: [INTEGRATION.md](INTEGRATION.md). Planned: [breaking](BREAKING.md).

Stage 1: stems, ball joints and branches. Stage 2: leaves. Stage 3: blossoms and fruits. Open: wind and visible growth.

## Independence
- Everything lives in `src/plants/`. Nothing in it imports from creatures, terrain or the app; a test enforces this.
- The only outside dependency is `three`.
- The host passes in where the plant stands (point and up direction).
- To reuse the system elsewhere, copy the folder without `demo/`.

## Layout
| Path | Content |
|---|---|
| `core/` | definition, presets, seeded random, growth into a node tree, leaf placement; no drawing |
| `render/` | a plant field of instanced balls, segments and leaves |
| `demo/` | flat ground, camera, panel and locales; the page is `plants.html` |

## Model
One repeated unit: a segment, the ball at its end, and the buds there. A bud becomes a branch or stays empty.
A node carries its position, thickness, branch order and the direction of its leaf, so stage 2 and stage 3
need no new data model.

| Rule | Effect |
|---|---|
| Leaf arrangement (alternate, opposite, spiral) | where buds sit; up to two branches per ball |
| Pipe model | thickness follows from what a part carries |
| Leading tip | side branches stay shorter than their parent |
| Growth direction | shoots pull upward, outward or downward |
| Gnarl | random kink at each node |

## Leaves
A leaf sits at a leaf place of a node: stalk and blade with a midrib, bent down by the droop. The outlines are in
`render/leaf-geometry.ts`.

## Blossoms and fruits
`core/organs.ts` puts them on the twigs, most at shoot tips; a preset sets shape, color, density and size. They are
static: no seasons, no ripening. `render/organ-geometry.ts` holds the shapes. One draw call per shape in a field, color
per instance, no shadows. The middle distance keeps a share of them; the impostors photograph them.

## Wood
The core gives every node a share of wood, thick parts first, set by the lignification. `render/bark.ts` draws it as
brown furrowed bark in the shader, without further draw calls. Moss with shell texturing is open.

## Trees
Broadleaf tree, spruce and willow use the same growth: the crown start keeps the stem bare, the crown shape sets the
length of the limbs by height, twigs carry clusters of leaves or needle sprigs, and a willow's twigs hang while its
limbs rise. At most two branches leave a ball, also on the spruce. Open: distance levels and field tiles for forests.

## Forest and climbing
Rendering uses three.js node materials (WebGPU). `core/colliders.ts` gives the wood as capsules; the host turns them
into physics (`src/world/plant-colliders.ts`), so the plant system stays independent. The trees in the spider world are in
`src/world/tree.ts`.

| Step | State |
|---|---|
| 1 Climbable trees in the spider world | done |
| 2 Forest on the terrain (`src/world/forest.ts`): tiles, a few grown variants per kind, colliders only near the creature | done |
| 3 Distance levels per tile: all, then thinned (`core/thin.ts`), then impostors (`render/impostor.ts`) | done |
| 4 At least ten kinds (new: fern, grass tuft, birch, pine) | open |

A change of level dissolves pixel by pixel (`render/fade.ts`). Without balls, segments overlap to hide the kinks.

Ground cover: bare soil with a hard, frayed edge around every plant (`src/world/soil-map.ts`, `src/render/soil.ts`) and three grass tufts (`render/tufts.ts`, laid out in `src/world/meadow-layout.ts`). Tufts have no colliders.

The kinds are in `core/presets.ts`. A rosette (fern, grass tussock) has long leaves on a tiny stem; bark colors are in `render/bark.ts`. Small kinds (`src/world/forest-layout.ts`) are drawn only close to the creature.

Open: ants hold only on the thick old tree; on thinner trunks they let go.

## Draw calls
`createPlantField` in `render/plant-field.ts` draws any number of plants in shared instances: one call for all balls,
one for all segments (a shader narrows each toward its top) and one per leaf shape and droop. Shadows draw them again.
A single plant is a field of one. The field is culled as a whole.

## Settings
Height, branching, gnarl, growth direction, branch angle, thickness, ball size, crown start, crown shape, leaf cluster, lignification, leaf arrangement, leaf shape, leaf size, leaf density, droop, and a button for a new seed.
Presets: herb, shrub, bamboo, sapling, broadleaf, spruce, willow. Values are defined in `core/`.

## Steps
All done. Each one ended runnable and tested.

1. Add the terms to `src/docs/vocabulary.md`.
2. Core, tests first: same seed gives the same plant; at most two branches per ball; thickness never grows toward
   the tip; no node below the ground; every setting changes the result in its direction; no outside imports.
3. Rendering: balls and segments.
4. Demo page with panel and both languages.
5. Presets, tuned by eye.

## Changes outside the folder
- `plants.html` and `vite.config.ts`: second page as a build input, so it ends up in `dist/`.
- `src/docs/vocabulary.md`, `src/src-tree.txt`, one link in `README.md` and `README.de.md`.

## Assumptions (change if wrong)
- The plant is shown fully grown and stands still.
- Plants do not move; the host may give their wood fixed colliders.
