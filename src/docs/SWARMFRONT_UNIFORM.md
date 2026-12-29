# SwarmFront uniform

Purpose and status of the outfit: **binding design, partly made**; read before changing its parts.

The humanoid's own soldier outfit, an original design. Each part of it is a part variant, so the base body stays as it
is.

| Part | State | File |
|---|---|---|
| head with helmet | made | `../shared/skeleton/bodies/humanoid-head-swarmfront-helmet.json` |
| torso | open | – |
| legs | open | – |

## Head

- **One surface** from the neck over the face to the helmet, plus the two eyeballs. No added pieces such as lids, straps
  or a shell on top.
- **Helmet:** dark, closed down to the brow at the front and over the ears at the sides, with a bead around its lower
  edge.
- **Face:** eyelids, nose and lips are shaped out of the surface; only the inner band of the lips is colored.
- **Few triangles:** fine only where a form needs it (eyes, nose, mouth), broad faces on cheeks, chin, neck and helmet.
  Swapping the diagonal of two triangles often helps more than another point.
- **Seam:** the ring at the foot of the neck is shared with the torso and never moved.

## Editing

In the body editor choose humanoid, head and the variant, or open it directly:
`editor.html?figure=humanoid&variant=swarmfront-helmet`. The colors are those of the body palette and the figure colors
(`../shared/skeleton/body-palette.ts`).

The head is built by `../../scripts/build-swarmfront-head.mjs`. Running it replaces the file, edits made in the body
editor included.

## Open

- The head has not been checked in motion.
- The helmet has no further details yet.
