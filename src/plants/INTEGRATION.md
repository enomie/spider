# Using the plant system in another project

## What you need
- `three`, in the version range of this repository's `package.json`.
- For drawing: `WebGPURenderer` from `three/webgpu`. The materials are node materials, so the classic `WebGLRenderer`
  cannot draw them.
- TypeScript with a bundler (imports have no file extensions).

Copy `src/plants/` without `demo/`. Nothing in it imports from outside except `three`.
The `*.test.ts` files need Vitest; leave them out if you do not use it.

| Folder | Gives you | Needs |
|---|---|---|
| `core/` | plants as plain data: nodes, leaves, blossoms and fruits | `three` math only |
| `render/` | meshes for that data | `three/webgpu`, `three/tsl` |

## One plant
Paths assume the folder was copied to `plants/` next to your file.

```ts
import { Vector3, type Scene } from 'three';
import { growPlant, placeLeaves, placeOrgans, PLANT_PRESETS } from './plants/core';
import { createPlantField } from './plants/render/plant-field';

export function addShrub(scene: Scene, point: Vector3, seed: number) {
  const definition = PLANT_PRESETS.shrub;
  const nodes = growPlant(definition, seed, { point, up: new Vector3(0, 1, 0) });
  const { leafShape: shape, leafDroop: droop } = definition.settings;
  const field = createPlantField([{
    nodes,
    bark: definition.shape.bark,
    foliage: { leaves: placeLeaves(nodes, definition, seed), shape, droop },
    organs: placeOrgans(nodes, definition, seed),
  }]);
  scene.add(field.object);
  return field; // call field.dispose() to remove it
}
```

- Give all three functions the same definition and seed; the result is then always the same.
- Add lights yourself. Shadows appear if the renderer and a light have them switched on.

## Your own kinds
A definition is plain data: `settings` (what the demo panel changes) and `shape` (fixed traits). Copy a preset and
change it. Do not edit the preset object itself; it is shared.

```ts
import { PLANT_PRESETS, type PlantDefinition } from './plants/core';

export const rose: PlantDefinition = structuredClone(PLANT_PRESETS.shrub);
rose.settings.blossomColor = '#b0102a';
rose.settings.fruitDensity = 0;
```

Fields and ranges: `core/plant-definition.ts`. Presets: `core/presets.ts`. To find values by eye, run `plants.html`
in this repository. Blossoms or fruits only grow if `shape` gives them a length.

## Other looks
- `shape.isFruitAtTips` keeps fruits to the ends of the shoots; `shape.stemGirth` makes the foot of the stem stouter.
- The fruit shapes `orb`, `squat` and `spike` glow; the first two can be looked into.
- With `hasBalls: false` neighbouring segments share their rings; `footBall` of a plant keeps one ball at its foot.
- `stemMaterials()` returns what all stems are drawn with, for a host that gives its wood a look of its own.

## Many plants
- **One field, many plants.** Pass them all to one `createPlantField`; they share draw calls. A field is culled as a
  whole, so for a large world use one field per map tile.
- **Grow once, place often.** Growing costs far more than copying. Grow a few variants at the origin, then place them
  with `movePlant`.
- **Build over several frames.** `plantFieldSteps` is `createPlantField` as a generator.

```ts
import { Vector3 } from 'three';
import { growPlant, movePlant, placeLeaves, placeOrgans, PLANT_PRESETS } from './plants/core';

const definition = PLANT_PRESETS.birch;
const nodes = growPlant(definition, 1);
const variant = { nodes, leaves: placeLeaves(nodes, definition, 1), organs: placeOrgans(nodes, definition, 1) };

export const copy = movePlant(variant, new Vector3(5, 0, 2), Math.PI / 3); // position, turn in radians
```

The result has `nodes`, `leaves` and `organs`; `createPlantField` takes the leaves inside `foliage`, as above.

## Distance levels
| Distance | Tool |
|---|---|
| close | the full plant |
| middle | `thinPlant(plant, minRadius, leafStride)`, field options `hasBalls: false` and fewer `sides` |
| far | `createImpostor(renderer, plant)` from `render/impostor.ts` |

- `createImpostor` takes a plant grown at the origin and returns `geometry` and `material`. Draw them with your own
  `InstancedMesh`. The geometry needs a per-instance attribute `fade` (one number, `1` is fully visible); without it
  nothing is defined to show.
- `createImpostorAtlas(renderer, plants)` puts several plants into one texture, so a single `InstancedMesh` draws
  them all; see its comment for scale and the `picture` attribute.
- `setFade(field, value)` dissolves a field: rising above zero it appears, the same value negated leaves through the
  other pixels. See `render/fade.ts`.

A complete tiled forest is host code and not part of the folder: `src/world/forest.ts`, `forest-layout.ts` and
`forest-far.ts`. Copy and adapt it if you want the same.

## Collision and gameplay
The system has no physics. `woodCapsules(nodes, minRadius)` returns the thick wood as `from`, `to`, `radius`, and
`capsulePose` says where an engine puts each; `src/world/plant-colliders.ts` shows this for Rapier.

Fruits burst with `hitOrgan` or `organsWithin`, then `removeOrgans`, `hideOrgan` of the field, and `render/juice.ts`
for the balls they scatter.

To break a plant, `hitPlant(nodes, origin, direction)` finds the segment a shot meets and `breakPlant(plant, node)`
returns `stump` and `piece` as plants of their own. `damagePlant(plant, node)` counts a hit and says whether the
segment gives way; `blastPlant` does this for everything an explosion reaches. `createFall` moves a broken piece,
`turnPlant` bakes it where it came to rest, and `render/splinters.ts` draws jagged ends and chips; see
[BREAKING.md](BREAKING.md).

For gameplay, read the data: `placeOrgans` returns every blossom and fruit with position, size and shape. Picking a
fruit means removing it from that list and building the field again, so keep such plants in a small field of their own.

## Grass
`render/tufts.ts` is independent of the plants: `createTuftField(capacity, from, to)` gives `meshes` to add, `set()`
to place tufts and `focus`, the point around which they stay visible.

## Limits
- Y is up. A tilted `up` turns stem and leaves, but blossoms and fruits still hang or open along world Y.
- `movePlant` only shifts and turns about Y.
- No wind, growth over time or seasons.
- Sizes are meters; use `scale` in the mount for a world of another size.

## Other engines
`render/` is tied to three.js. For another engine, either port `core/` (it only uses vector math) or run it as a
build tool, write the returned data to JSON and draw it with that engine's instancing.
