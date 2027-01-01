# Performance: budgets and measurements

The rule for all games is in the General-Project-Guidelines repo (`docs/performance.md`). The meter, display and
benchmark are a copy of its measuring kit (`src/measure/vendor/`, `node scripts/sync-measure.mjs`, never edited here).
Budget values: `src/shared/budgets.ts`. Only the demo page (`src/main.ts`) is measured.

## How to measure

Measuring is on while developing and, in a built page, with `?perf`. Figures of a developing build are not
representative. Key F8 hides the display, and then nothing is measured.
Drag it to move it; a double click puts it back.

Pick the creature, reload for the same starting place, keep the page visible, then run `await debug.benchmark()` in the
console. Options: `seconds`, `load` (`walk`, `sprint`). Use the report only if `isTrustworthy` is true.

`tick` is the simulation step of a frame (actor and shooting); the demo has no fixed base tick.
