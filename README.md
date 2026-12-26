# spider

Node-based spider and centipede animation kit for three.js and Rapier: fast running, jumping, scrambling over terrain
and obstacles, walking on walls and ceilings. Built to be copied into other games, like `suspension`.

**Status:** milestone 7 (all planned milestones): spiders and centipedes built from data and editable live run over terrain, obstacles,
walls and ceilings, jump and fall. See [src/docs/PLAN.md](src/docs/PLAN.md).

## Run
```bash
npm install
```
```bash
npm run dev
```
Port: see `vite.config.ts`. Tests: `npm test`. Build (runs the tests first): `npm run build`.

## Idea
A creature is data: a chain of body nodes, legs attached to them, each leg a chain of segments with joint ranges.
The kit places the feet on whatever surface is there and derives the body pose from them. Movement is animation
with collision queries, not motor-driven joints, so speed is not limited by simulated motors.

## Documentation
| File | Contents |
|---|---|
| [src/docs/REQUIREMENTS.md](src/docs/REQUIREMENTS.md) | What the kit must do, what it does not do |
| [src/docs/ARCHITECTURE.md](src/docs/ARCHITECTURE.md) | Approach, layers, frame flow, folders |
| [src/docs/CREATURE_DEFINITION.md](src/docs/CREATURE_DEFINITION.md) | The data that describes a creature, default creatures |
| [src/docs/PLAN.md](src/docs/PLAN.md) | Milestones, decisions, open questions |
| [src/docs/vocabulary.md](src/docs/vocabulary.md) | One name per concept |

`prototype/` holds an earlier single-file experiment; it is reference only.

German version: [README.de.md](README.de.md)
