# Project rules for AI assistants

Full guidelines: https://github.com/enomie/General-Project-Guidelines (README.md). Short version below.

## Before every task
- **Clarify before building.** No guesswork. If you find the likely answer yourself, confirm it. Decide trivia yourself and state the assumption. For bigger tasks, summarize the plan and wait for an OK.
- **Reuse before building.** Read `src/src-tree.txt` (once it exists) and `src/docs/vocabulary.md`, search the code, extend before creating. No parallel systems; replace old code when superseding it.
- **Find the doc** in [src/docs/README.md](src/docs/README.md): one line per doc, which are binding.
- **Vocabulary first.** Add new terms before using them in code.

## Fix the root cause, never a workaround
- Always find why it happens and fix it where it arises: no smoothing filter, clamp, special case or loosened test over a
  symptom. "Optimize the code" means this, not polishing the output.
- A test threshold is loosened only for a cause that is real and named, and the user is told.

## Do only what was asked
- Change only what the request names. If more is needed, say what and why and wait for a yes.

## No fake animation
- **Never blend or interpolate between poses to fake a movement.** A creature acts only by the push of its own legs and body. Walking is computed with planted feet; falling and turning over are physics; from belly down the walking code raises the body on planted limbs.
- **Behavior follows position:** read how it lies or stands now, then act on that. No fixed timeline.
- **Same rule for every animal:** getting up and turning over from the back work alike for all of them.
- Old blended code is no template; do not extend it. Design: [src/docs/GETTING_UP.md](src/docs/GETTING_UP.md).

## Icons
- Central icon set: the `icons/` folder of the General-Project-Guidelines repo (local clone). Project icons live in `src/icons/`, one SVG file per icon.
- Before drawing a new icon, look in the central set and reuse it if the function already exists.
- New icons are SVG files (never only inline in code). Afterwards run `node scripts/icon-sync.mjs`; report conflicts and let me decide. Commit in the central repo only when I ask.

## Audio
- Reuse `beat-studio-v5` (sounds, effects) and `speech-synthesis` (voices and voice effects, own implementation); sync copies, never edit them in the game, no further audio or effect system in the game. Details: `docs/audio.md` in the General-Project-Guidelines repo.
- **Voices are improved at the source.** Voices, grunts and voice effects are fixed or extended in `speech-synthesis`, even if only one game needs it, then synced. The game only chooses the voice and says when something happens. Never copy or rebuild the synth.

## Language
- Code, comments, docs, commit messages: **English**. German only in `locales/de.json` and `README.de.md`.
- No hard-coded UI strings; use i18n.

## Docs
- Short. **No concrete values** in docs; point to the file that defines them.

## Structure and tooling
- `src/` frontend, `scripts/` tooling, `.backups/` hidden and git-ignored.
- After adding or removing files: `node scripts/src-tree.mjs`. Before bigger changes: `node scripts/backup.mjs`.

## Naming
- `camelCase` variables and functions (verb first, booleans `isX`/`hasX`), `PascalCase` types, `UPPER_SNAKE_CASE` constants, `kebab-case` files. No abbreviations, no German names in code.

## Testing
- Vitest. Bugfix = failing test first. `npm run build` runs the tests first.

## Deployment
- Apache only. `dist/` must work from any folder: relative base, no server dependencies.

## Dev server port
- Never a default port; random free 5-digit port in the Vite config with `strictPort`.

## Git
- `main` always works; branches `feat/`, `fix/`, `chore/`. Small commits with prefix. Never commit secrets, `node_modules/`, `.backups/`, build output.

## Project-specific
- Purpose: node-based spider and centipede animation kit, see [README.md](README.md).
- Plan and open questions: [src/docs/PLAN.md](src/docs/PLAN.md).
- Terrain is copied from `suspension` and stays unchanged here.
- Entry points: `src/core/index.ts` (kit), `src/main.ts` (demo). Dev port: see `vite.config.ts`.

## Backboned animals
- Gecko, tiger, chimpanzee and human are the model examples, inherited like genetics: **gecko > tiger > chimpanzee > human**.
  What the older one can, the next one gets and adapts.
- **All four can always do everything** (ideal): duck, walk, trot, gallop, jump off the hind legs and land, climb walls and
  ceilings, pull themselves up with the legs helping. See [src/docs/VERTEBRATES.md](src/docs/VERTEBRATES.md).
- **No human-only exceptions:** all four can also walk upright on the hind legs alone; the human only prefers it.
- Gaits: the chimpanzee walks, trots and gallops. The human does the same on all fours, and ducked or crouched moves much
  like the chimpanzee; only its preference for the upright gait is its own.
- Climbing trees and rock faces (not built walls) is on all four limbs, the same for every backboned animal.
