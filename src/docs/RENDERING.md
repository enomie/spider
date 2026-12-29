# Rendering

Purpose: the look of creatures, ground and sky. Read before changing drawing. Status: **proposal, partly built**.

Proposal for the look of the creatures. Built so far: the skin in the definition and gloss with its environment map
(`src/render/skin-materials.ts`, `sky.ts`), velvet, fur on all body parts with distance levels (`fur.ts`,
`distance-level.ts`), and markings, backlight and wet gloss (`decoration.ts`).

## Starting point
- The renderer is `WebGPURenderer` (`src/render/stage.ts`); TSL works on it, including the WebGL fallback.
- Creatures are simple geometry with materials shared per skin (`src/render/creature-visual.ts`).
- Terrain has its own TSL material. The copy stays unchanged; only its color is replaced (`src/world/terrain.ts`).
- No new dependency is needed.

## Goals
- Beetle gloss.
- Furry body parts.
- Patterns and details from shaders, without painted textures.

## Skins
The definition picks a skin per body part; the renderer will map it to a material.

| Skin | Technique | Cost |
|---|---|---|
| chitin | plain node material, noise for roughness and bumps | low |
| gloss | physical node material with iridescence and clearcoat | low to medium |
| velvet | physical node material with sheen | low |
| fur | shell texturing | high |
| satin | physical node material, rough, weak reflection, shallow grain | low |
| enamel | car paint: flakes under a clear coat | low to medium |
| metal | brushed metal through uneven roughness | low |
| translucent | view ray sampled through lobes and a gut inside the part (`translucent.ts`) | low to medium |

## Beetle gloss
- The color shift is strongest at grazing angles; its film thickness is varied by noise; pits through the normal.
- Needs an environment map, otherwise gloss looks flat. It is painted from the sky colors and set on the gloss
  materials only, so the terrain looks as before.

## Fur (shell texturing)
- Instanced shells per part; the instance index is the layer, pushed out along the normal.
- Noise cuts the hairs out of each layer; no alpha blending.
- Hairs bend toward the tip with gravity and movement.
- Hair density follows world size, not mesh scale, so all parts match.
- The pattern is fixed to the part, so it does not swim while walking.
- Only the base mesh casts shadows.
- Shells are drawn outside in; short hair gets fewer of them (`distance-level.ts`).
- Fewer layers at distance; velvet as the farthest level.
- Long single bristles would be their own geometry, not shells.

Skeleton animals wear the same shells on their skinned body (`wearSkin`), one instanced draw per animal. What is furry,
how long, and where stripes run is set in `src/shared/skeleton/animal-coats.ts`; the triangle colors of the body net
stay the base color.

## Measured cost of fur
One furry creature on a desktop machine with WebGPU, frames rendered back to back:
- The cost grows with the number of layers and, much more, with the screen area covered by fur.
- Fur on every part is clearly the largest share of the frame close up; fur on one abdomen was small.
- Every part is its own draw call; instancing across parts would be the next step if several creatures run at once.
- Not measured: the WebGL fallback, mobile devices, several creatures.

## Shared by living creatures
- Leg segments swell in the middle and joints stand out as rings. Hard machine skins keep straight tubes.
- Plates and shields have a dark rear edge, so overlapping parts read apart.
- A pincer has a closed hand with two curved fingers, the outer one opening now and then; a stinger is a hooked point.

## Drop tips
- Claws, fangs, stingers, blades and pincer fingers are one shape: a closed drop (`drop-geometry.ts`). Its attach point is
  the middle of the round bulb, so the bulb closes the end it sits on, however the tip turns.
- The instance pool (`instance-pool.ts`) draws all tips of the same shape and look as one instanced mesh, and the joint
  balls likewise. Leg and appendage segments are pooled too, except those with seams. The shells of furry
  joint balls and segments are one instanced mesh per creature, surface and size (`fur.ts`);
  translucent instances get their place as attributes. Creatures that are given the same pool share them; without one, each
  draws its own.
- The grain of an instanced part is measured with the size of its instance, so it stays on the part.
- In the ragdoll, stingers, pincer fingers and blades have a collider of their own (`src/core/creature-ragdoll.ts`).
- The toe claws of the skeleton animals come from the same pool (`src/render/skeleton/skeleton-visual.ts`).

## Orb eyes
- A definition with `eyeOrb` has glowing balls for eyes, drawn like the fruits of the plant system but opaque; they
  come from the instance pool (`skin-materials.ts`).

## Relief
- Shape that changes the outline is part of the geometry (`body-shapes.ts`): plates, gaster rings, folds and eye mound of the turret, teeth and
  mounds of the carapace.
- Relief too fine for geometry tips the normal in the shader (`decoration.ts`): grooves and rivets of sheet metal, granules.
- Slopes are computed from the geometry, not from screen derivatives, which show as blocks of pixels.

## Ants
- Body shapes are bent spheres (`body-shapes.ts`), legs swell in the middle and end in claws. Only the look changes.
- Head and gaster wear opaque lacquer, thorax and waist stay translucent.
- The rings of the gaster overlap like roof tiles; the marking colors their rear edge.

## Mottling
- Blotches of two sizes, darker flanks, a paler belly and uneven leg rings, fixed to the part.
- Works on any opaque skin; a definition may weaken the leg rings.
- With fur, every hair has its own tone.

## Translucent
- The ray length through a sphere or cylinder is computed directly, so nothing is baked and moving parts need no extra work.
- The innards are sampled along that ray and fade out softly; a solid inner shape would read as a ball in a ball.
- Innards shift against the surface when the view turns; thin and empty places light up against the sun.
- Nothing behind the creature shows through.
- Legs hold one soft core along their axis.
- A definition may set pigment and luster.
- Relief markings work on it too.
- Worn by the bodies and legs of the harvestman and the ants and by the legs of the house centipede.

## Metal spider
- Foot pads and the coupling between dome and pod are drawn only, too.
- Lenses are dark coated glass, seams are a marking with relief: grooves, and a riveted collar near the upper joint of each segment.

## Further effects
- Markings: the definition names one per body part; drawn in meters on any skin, fur included.
- Backlight: legs, palps and antennae glow faintly at the edges and light up when seen against the sun. It ignores shadows; a definition may strengthen it, which also lets light
  through body and all other parts.
- Wet gloss on eyes and on the points of fangs and claws; chelicerae themselves wear their skin.
- The highlight on an eye is the mirror image of the sun in an environment map of its own (`sky.ts`), so it moves with the
  view and the creature. It ignores shadows.

## Ground
- Color: lighter where flat, darker where steep, mottled; roads keep theirs (`src/render/ground-color.ts`).
- Lawn: shells on a patch around the creature that follows it (`lawn.ts`, `lawn-patch.ts`).
- The patch shares the vertices of the finest terrain tiles and fades into the terrain with distance.
- Lawn shells are drawn top down and have triangles only within their fade.
- Bare soil shows near the creature only and shrinks away before the edge of its map (`soil-map.ts`).

## Sky
A module of its own (`src/sky/`, entry `index.ts`) that needs only three.js and `WebGPURenderer`; a test keeps it so.
How to use it in another game: `src/sky/INTEGRATION.md`.

- `createSky`: sun disc and drifting clouds from the three.js `SkyMesh`, flickering sun rays (`sun-rays.ts`) and the haze
  color for the fog. Tone mapping applies to the sky alone.
- `createGodRays`: draws the scene and smears the visible sky around the sun away from it, at a reduced size
  (`god-rays.ts`). With the sun out of view the scene is drawn directly.
- The game sets sun height and direction (`src/render/sun.ts`); light, shadows and fog follow (`stage.ts`).

Known limits: the sun rays of the sky also shine through its clouds; god rays cannot be added to another
post-processing chain yet. `createSunDisc` (`sun-disc.ts`) is the disc with its rays for games with their own sky.

Measured on a desktop Apple GPU with WebGPU, frames rendered back to back:
- The sky with clouds is the main cost, also when little of it shows. It is drawn last, so covered pixels cost less.
- God rays add little on top, close to the noise of the measurement.
- Not measured: the WebGL fallback, mobile devices.

## Not planned
- Virtual texturing: the creatures are small and procedural. If textures are needed, use small tiling or
  compressed ones.

## Order of work
1. ✓ Skin per body part in the definition, with vocabulary terms first.
2. ✓ Gloss and environment map.
3. ✓ Fur on one abdomen as a test; measure the cost.
4. ✓ Fur on the other parts, distance levels.
5. ✓ Patterns and further effects.

## Open questions
- Which presets get which skin?
- What frame rate and which device set the budget? The values in `src/shared/budgets.ts` are assumed, not decided
  ([PERFORMANCE.md](PERFORMANCE.md)).
- One creature or several at once? This limits the number of shells.
