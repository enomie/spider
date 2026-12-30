# Locomotion test course

A page of its own, `locomotion-test.html`, to tune movement together.
Stations: `src/world/test-course.ts`. Page and keys: `src/app/locomotion-test.ts`. Autopilot: `src/app/autopilot.ts`.

## Goal
- One plain test course with good light, so that feet and body posture are easy to see.
- Switch quickly between stations, so that both of us look at the same case.

## Scene
- No trees, no forest, no lawn.
- Every surface of the course carries only the meter grid, laid in world coordinates, so sizes and step lengths can be read off.
- Creatures and humanoids keep their textures.
- Bright sun with shadows.

## Creatures
All presets can be picked, the humanoids included.

## Stations
Flat ground, steps and stairs, ramps, ledge and drop, gap, beam, wall, ceiling, rough ground.
All stations stand in one scene; each is defined once, as data.

## Controls
- Pick a station by key, list or URL; the creature and the camera jump to its start. The URL also names the creature.
- Autopilot runs the station in a loop and tries the jump key where it gets nowhere. A movement key takes over; another key hands back. A button lets the autopilot run instead of walk; duck and jump work at any time, also while it steers.
- Reset, pause, slow motion.

## Limits
- Movement code and terrain stay unchanged by this work.
- A creature that cannot manage a station is left as it is; that is a finding to tune later.

## Findings to tune
- Gap: the autopilot does not jump; take over to try jumping.
- Ceiling: creatures differ. A wolf spider goes round the roof and over the top; a worker ant drops and tries again.

## Sizes and order
The backboned animals are shown at about the same size (`src/app/compared-sizes.ts`), in the order they are worked on:
gecko, tiger, chimpanzee, human, each building on the one before (the lobe-finned fish they start from is not built).
Speeds are not scaled with the size.
