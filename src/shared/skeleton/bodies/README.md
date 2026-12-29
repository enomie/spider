# Body files

Saved by the body editor, named after the animal (`tiger.json`, `chimpanzee.json`, `gecko.json`, the last one shaped magnified); without one the body is generated. The humanoid has
one file per part (`humanoid-head.json`, `-torso`, `-legs`), first imported by `scripts/import-character-parts.mjs`.
Further variants of a part are `humanoid-<part>-<variant>.json`; editor and demo offer every file found here.

The variants `swarmfront-helmet` of the head, `swarmfront-jetpack` of the torso and `swarmfront-boots` of the legs belong to the [SwarmFront uniform](../../../docs/SWARMFRONT_UNIFORM.md).

The hands of the torso, with fingers, are built by `../../../../scripts/build-hand-torso.mjs`
(`../../../core/skeleton/hand-net.ts`) in place of the imported mitten; run it again after the import.

The body editor takes view links, so a body can be opened as it is to be looked at; the parameters are read in
`../../../editor/view-link.ts`.
