# SwarmFront uniform

Purpose and status of the outfit: **binding design, partly made**; read before changing its parts.

The humanoid's own soldier outfit, an original design. Each part of it is a part variant, so the base body stays as it
is.

| Part | State | File |
|---|---|---|
| head with helmet | made | `../shared/skeleton/bodies/humanoid-head-swarmfront-helmet.json` |
| torso with jacket | made | `../shared/skeleton/bodies/humanoid-torso-swarmfront-jacket.json` |
| legs with boots | made | `../shared/skeleton/bodies/humanoid-legs-swarmfront-boots.json` |

## Head

- **One surface** from the neck over the face to the helmet, plus the two eyeballs. No added pieces such as lids, loose
  straps or a shell on top.
- **Chin strap:** one dark gray band with few faces, shaped out of the surface and raised a little, from under the chin
  along the jaw up to the helmet; the part under the chin is light gray and thicker.
- **Collar:** a ring at the foot of the neck in the color of the chest plate.
- **Helmet:** dark, closed down to the brow at the front and over the ears at the sides, with a bead around its lower
  edge.
- **Hair:** a little shows below the helmet, a sideburn and a strip at the nape, in the hair color of the figure.
- **Face:** eyelids, nose and lips are shaped out of the surface; only the inner band of the lips is colored.
- **Few triangles:** fine only where a form needs it (eyes, nose, mouth), broad faces on cheeks, chin, neck and helmet.
  Swapping the diagonal of two triangles often helps more than another point.
- **Seam:** the ring at the foot of the neck is shared with the torso and never moved.

## Torso

- **One surface** with arms and hands: every detail is shaped out of it. No added pieces.
- **Few triangles** and no complicated spots.
- **Jacket:** dark like the trousers, with a dark collar band.
- **Shape:** a man's back, broad at the armpits and along the flanks so that hanging arms lie close; full shoulders that keep
  a fold to the flank when an arm is raised.
- **Chest:** a flat plate; nothing like suspenders or straps.
- **Back:** bare jacket, no pack: shoulder blades, a shallow groove along the spine, hollow above the hips. Packs are
  things of their own ([PLAN.md](PLAN.md)).
- **Glow:** the forearm screens shine by themselves, see [Glow and status light](#glow-and-status-light).
- **Forearms:** a flat device with a screen on each, on the side of the back of the hand.
- **Hands:** dark gloves.
- **No magazines** on the body.
- **Seams:** the rings at the neck and the waist are shared and never moved.

## Legs

- **One surface** from the waist to the soles: trousers, boots and every detail. No added pieces.
- **Few triangles** and no complicated spots; no laces, buckles or pockets.
- **Trousers:** dark, looser than the base, bagging out over the boots.
- **Details:** a belt, a pad on each knee that stands out a little, high black boots on a sole with a slight edge.
- **No holster:** the right half mirrors the left one.
- **Seam:** the waist ring is shared with the torso and never moved.

## Glow and status light

The status light sits on the jetpack, a thing of its own (`../shared/backpack.ts`, set with `setStatus` of
`../render/backpack-view.ts`); the body editor does not show it.

Some colors of the body palette are **glow colors**: what is painted with them stays bright in the dark. It only shines
itself and lights nothing around it. There is one for the status light and one for screens. Any face can be painted
with them in the body editor.

The **status light** shows every other soldier how much fuel its wearer's jetpack has:

| State | Jetpack | Light |
|---|---|---|
| `full` | enough fuel | calm |
| `low` | little fuel | calm, in a warning color |
| `sputter` | about to cut out | in an alarm color, blinking |

- Colors and strengths: `GLOW_COLORS` and `STATUS_LOOKS` in `../shared/skeleton/body-palette.ts`.
- Drawing: `../render/skeleton/body-glow.ts`.
- **The game chooses the state**, for each soldier on its own, with `setStatus` of the body visual
  (`../render/skeleton/body-visual.ts`). From which fuel level on it counts as low is the game's choice.
- **To try it out**, the body editor offers the states in a dropdown while the humanoid is shown.

## Editing

In the body editor choose humanoid, the part and the variant, or open it directly:
`editor.html?figure=humanoid&variant=swarmfront-helmet`,
`editor.html?figure=humanoid&part=torso&variant=swarmfront-jacket` and
`editor.html?figure=humanoid&part=legs&variant=swarmfront-boots`. The colors are those of the body palette and the figure colors
(`../shared/skeleton/body-palette.ts`).

The head is built by `../../scripts/build-swarmfront-head.mjs`. The torso is built by
`../../scripts/build-swarmfront-torso.mjs`, the legs by
`../../scripts/build-swarmfront-legs.mjs`. Running a script replaces its file, edits made in the body editor included.

## Open

- The head has not been checked in motion.
- Torso and legs have been looked at running, not yet jumping or climbing.
- The helmet has no further details yet.
- SwarmFront does not show this figure yet, so no game sets the status light.
