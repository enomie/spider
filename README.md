# spider

Node-based spider and centipede animation kit for three.js and Rapier: fast running, jumping, scrambling over terrain
and obstacles, walking on walls and ceilings, flying on insect wings, going limp as a ragdoll and getting up again. Built to be copied into other games, like `suspension`.

**Status:** all planned milestones: spiders and centipedes built from data and editable live walk and sprint over terrain,
obstacles, walls and ceilings, jump from a stand or a run, land and fall. A winged
ant takes off, flies and lands on any surface; a dragonfly also glides and flies backwards; a cockchafer pumps, opens its wing cases and lands hard.
Presets include animals and a mechanical metal spider.
Every one of them can duck and be played in third or first person. See [src/docs/PLAN.md](src/docs/PLAN.md).

## Run
```bash
npm install
```
```bash
npm run dev
```
Port: see `vite.config.ts`. Tests: `npm test`. Build (runs the tests first): `npm run build`.
Controls are shown in the demo, including a debug view of what the creature senses.

The demo has built-in measurements and a benchmark: see [src/docs/PERFORMANCE.md](src/docs/PERFORMANCE.md).
`src/measure/vendor/` is a generated copy, never edited here; `npm run sync:measure` renews it.

## Idea
A creature is data: a chain of body nodes, legs attached to them, each leg a chain of segments with joint ranges.
The kit places the feet on whatever surface is there and derives the body pose from them. Movement is animation
with collision queries, not motor-driven joints, so speed is not limited by simulated motors.

## Animals
Vertebrates on their own skeleton live in the same kit ([plan](src/docs/SKELETON_ANIMALS.md)): a tiger that walks, runs, leaps and
climbs, a gecko that walks and climbs, a chimpanzee that walks on its knuckles, and a humanoid that walks, runs, jumps
and climbs. They can be posed by sliders, go limp and get up again. The demo offers them in the same dropdown as the
creatures.

## Plants
A separate node-based plant system lives in [src/plants/](src/plants/PLAN.md) and depends only on three.js. Its demo is
the page `plants.html`.

## Documentation
Start at the index: [src/docs/README.md](src/docs/README.md). Plan for one movement system:
[src/docs/UNIFICATION.md](src/docs/UNIFICATION.md).

`prototype/` holds an earlier single-file experiment; it is reference only.

German version: [README.de.md](README.de.md)
