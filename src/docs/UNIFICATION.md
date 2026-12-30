# One movement system for all

> The human's own walking code (`upright-*.ts`) is gone; where this names it, read git history. Today's movement:
> [VERTEBRATES.md](VERTEBRATES.md).

Purpose: the plan for making movement one system for every animal and the humanoid: state today, work per stage, open
points. Read before any change to walking, IK, contact, jumping, climbing or getting up. Status: **binding plan**; how far
each stage is: [Progress](#progress), what comes next: [Next steps](#next-steps). The requirements themselves are in [REQUIREMENTS.md](REQUIREMENTS.md) (M17 to M27).

"Arthropods" are the creature kit (`core/creature/`), "four paws" are tiger, chimpanzee and gecko, both they and the
humanoid are skeletons (`core/skeleton/`). Paths are under `src/core/`.

## Rules for every stage
- No fake animation, behavior by position, the same for every animal (M17, M18; [CLAUDE.md](../../CLAUDE.md)). The old
  blended code is no template.
- Walking is computed with planted feet, not physically simulated (decided); physics is for falling, lying and getting up.
- One solution for all; a body differs by its data, not by its own code path. Only hands of humans are an addition (M22).
- An improvement is built into the shared code and checked on the other animals.
- A change to how an animal feels is tried on one animal and judged by the user before the others get it.
- A stage is done when every animal passes the same tests for it. No check is loosened or skipped without saying so.

## Today
| Task | Arthropods | Four paws | Humanoid | Stage |
|---|---|---|---|---|
| Body description | `LimbBody` | `LimbBody` | `LimbBody` | 1 |
| IK | `ik` (`leg-solver`, `reach`) | `ik` (`skeleton/living-limbs`, `reach`) | like four paws | 1 |
| Planting feet | `step-planner` | `step-planner` | like four paws | 2 |
| Gait, ground sensing | `gait`, `surface` | same | same | shared |
| Contact with the world | some states | some states | some states | 3 |
| Looking ahead | `perception` (reported only) | `skeleton/body-path` | `skeleton/upright-ahead` | 4 |
| Trunk and steering | `creature/steering`, trunk follows feet | `skeleton/walk`, trunk leads | `skeleton/upright-walk` | 4 |
| Jumping, falling, landing | `creature/jumping`, `falling`, `airborne` | `skeleton/flight` | `skeleton/upright-leap` | 5 (`jump`, `absorber` shared partly) |
| Climbing | like walking | the walk, with own speed and paw order | `skeleton/upright-climb`, `upright-mantle` | 6 |
| Getting up | `get-up`, `takeover` | `get-up`, `takeover` | `get-up`, `takeover` | 7 |
| Breathing, looking around | `creature/breathing`, `gaze` | `skeleton/idle` | `skeleton/idle` | 4 |
| Hands, carrying, weapons | – | – | `skeleton/grasp` | stays, humans only |

Wings, flying and severed legs are abilities of single bodies, not a movement system, and stay as they are.

## Progress
Judged from the code and the tests in it; the tests were not run and nothing was judged by eye for this overview.

| Stage | State | Missing |
|---|---|---|
| 1 Body and IK | mostly built | ranges wider than anatomy; hands, feet, toes, shoulder blade unchecked |
| 2 Footwork | one planner; goals not met | four paws' neighbors and turning, climbing paw by paw, step rates |
| 3 No penetration | trial only, stopped | every state but walking and standing, skeletons, self and others |
| 4 Look ahead, trunk, steering | not started | only small helpers are shared |
| 5 Jump and landing | shared modules built | foot jumps at push off and touch down, landing limit, righting unproven |
| 6 Climbing | not started | the humanoid has its own climb; grip is not data |
| 7 Getting up | one rule, old systems deleted | proof per body and lie: tests cover only a wolf spider and a tiger on its belly |
| 8 Delete old systems | partly (stages 2 and 7) | follows 4 to 6 |

## Stages
The order matters: each stage builds on the ones before. "Trial" is the first animal a visible change is tried on;
"proposed" means the user has not chosen it.

### 1. One body description and one IK
**State:** `limb.ts` describes every body; `ik.ts` solves walking legs, living skeleton limbs (within `living` ranges)
and the muscles of ragdolls. A creature has its `LimbBody` alive and limp. The living ranges are narrowed to what the recorded runs of
`skeleton/limb-range.test.ts` use (never inside the ragdoll range); `limb.test.ts`, `ik.test.ts` and that test guard it.
**Work:** narrow the ranges still wider than anatomy by changing the poses that need them; solve hands, feet, toes and
shoulder blade within ranges too.
**Done when:** every living and limp body is read through `LimbBody`, and every drawn joint is range checked, with no
joint free to turn all the way round without a reason in its anatomy.
**Risks:** narrower ranges change how animals stand and move; the gecko's elbow and knee need sideways play.
**Depends on:** nothing. **Trial:** gecko, the furthest outside its ragdoll ranges (proposed).

### 2. One footwork for all (M20)
**State:** one planner for every body (`step-planner.ts`): when a foot lifts (`planStep`), where it finds a foothold and
how far it reaches (`findFoothold`), how long it swings (seconds) and along which path (`swingFoot`). A body hands in its
limbs and speeds as data (`creature/probe.ts` with `creature/stepping.ts`, `skeleton/footwork.ts`). The former drag of an
arthropod foot that could not step is removed. `footwork.test.ts` skips what is not met; not judged by eye.
Jumps, landing and climbing use it too (stage 5).
**Ideas sent with the requirement, not yet checked against the code:** a fixed beat (eight legs in alternating groups of
four, four legs in diagonal pairs or singly), an own reach for every leg, touching down ahead of the rest point.
**Work:** decide the step rate of the other arthropods; legs must not cross or tangle.
**Done when:** `footwork.test.ts` has no skip except wave gaits by design, checks that legs do not cross, and also
asserts sprint, climbing and rough ground.
**Risks:** holding paws back broke climbing, ledge grabs and smooth paws when tried; moving feet closer in broke the
mantis' tree climbing.
**Depends on:** 1. **Trial:** wolf spider for step rate, tiger for the four paws.

Root-cause rework of footholds and body path, for stages 2 and 4: [FOOTSTEPS.md](FOOTSTEPS.md).

### 3. No penetration, ever (M23)
Posture must never glitch into geometry only because one state forgot to check. Contact is a property of the body,
present in every state from the start, not a feature added per state.

**State:** work steps 1 to 3 built and merged; step 4 was stopped half way and is merged unfinished and unjudged.
- Measure: `penetration.ts`, run over every body and state by `penetration-bench.ts`.
- Body volume: `body-volume.ts` (skeletons: `skeleton/skeleton-volume.ts`), drawn in the debug view of every body.
  Thickness is that of the segments, not of the drawn skin. The last segment of a leg may sink to its axis, as the foot
  point lies on the surface.
- Resolver: `resolver.ts`, on for creatures marked `isSolid` (the trial animal), and only while it walks or stands on
  the floor with whole legs; after leaving the floor only once it is steered again. Against the world only.
- Not covered: every other state (they are unchanged), self and other bodies, other animals, skeletons, bending of a
  long body, rotation in the sweep, the drawing between two ticks. Under a height field the measure sees only what is
  near its surface.
- Found: switched on after a landing, the resolver keeps the legs out of rocks, but the body then rests further from the
  target than `landing.test.ts` allows; without it the legs end deep inside. Switched on on walls and in jumps, climbing,
  jumping and rough-ground checks failed. A thin rod at head height can now stop the trial animal for good.

Elsewhere contact is up to each state. `surface.keepOutside` holds the trunk of creatures in some states and of bending
bodies; `body-clearance.ts` keeps their drawn trunk nodes out; neck, head and tail of skeletons give way
(`skeleton/spine-chain.ts`); feet find their own footholds; limp bodies have colliders, but most of their parts pass
through each other; Legs, appendages, wings and skeleton trunks can
clip. Laying on the back and handing over write a pose without any check.

**Design**
- **Body volume:** one set of shapes for every body, built from `LimbBody` plus head, tail, appendages, wings and
  carried objects: a capsule or the like per segment, the same alive and limp.
- **One resolver, the last step of every tick:** states only *propose* a pose. The resolver moves the body from its last
  valid pose toward the proposal, sweeping the volumes so that nothing thin is skipped. Only its result is drawn and
  becomes the next last valid pose. No state writes a drawn pose itself.
- **Contact is felt:** what cannot go there stops, slides or bends at the joints (the IK solves against the contact),
  and the state reads back where the body really is.
- **World, self and others:** terrain and obstacles, the body's own parts (neighbors at a joint excepted), other bodies
  and moving objects.
- **Already inside** (spawn, moving object, edit, preset change): pushed out over several ticks, never moved in one.

**Work, in this order**
1. A measure first: deepest penetration of any segment, per body and state, in a shared test bench. It shows what
   glitches today.
2. Body volume for every body; drawn in the debug view.
3. Resolver with sweep, against the world, on the trial animal, walking and standing.
4. The other states of the trial animal: jump, fall, landing, climbing, getting up, limp, hand-over, laying on the back.
5. IK and footholds answer to contact; then self and other bodies.
6. All other animals; remove the per state checks that the resolver replaces.

**Done when:** one test drives every animal through every state and transition among thin, sharp, low and moving
obstacles, and no segment is ever deeper than the agreed tolerance; a new state cannot draw a pose without the
resolver; the cost per tick is measured and accepted.
**Risks:** many queries per tick (coarse check first, fine only near something); a body stuck or jittering in narrow
places; folded poses that tuned gaits and climbing rely on become impossible; ragdoll self collision can blow up light bodies.
**Depends on:** 1. Comes before 4 to 7, so every merged state goes through it. **Trial:** wolf spider (proposed).

### 4. One looking ahead, trunk and steering
**State:** three ways to look ahead; three trunk models; steering shares only small helpers (`control-frame.ts`).
**Work:** one look ahead from `perception.ts` reporting for every animal step, wall (wide or narrow), drop, gap,
obstacle at head height and slope; whether an animal climbs, stops or walks down is data. One steering: direction, turn,
speed up, brake with a braking distance; walking sideways is a data value. One trunk that **follows the planted feet**
(decided): height and pitch come from the ground under front and hind feet, the humanoid being one pair under an upright
trunk. One idle behavior (breathing, looking around).
**Done when:** step, wall, edge, gap, slope and turning on the spot are tested for every animal against the same module.
**Risks:** tiger, chimpanzee, gecko and humanoid feel different, most when climbing.
**Depends on:** 2, 3. **Trial:** tiger.

### 5. One course for jumping, falling and landing
Requirements: M7, M8, M11, M12, M25, M26, M27.

**State:** one course for every body. Some checks are skipped as not met; not judged by eye.
- Push off: every body waits for a planted limb and scales its strength (`push-off.ts`); no timed rearing.
- Flight: the body turns by its spin; fastest rate and change come from the mass and length of legs and tail against
  the trunk (`air-body.ts`). What is left at touch down is turned at the same rate, the bending nodes of long bodies
  too. The humanoid turns only about the vertical.
- Legs: moved by the step planner; a planted one stays until it is stretched; landing uses `touch-down.ts`.
- On ledges and walls hands and feet are moved by the planner (`skeleton/upright-hold.ts`) and the hips follow them,
  without timed places (`skeleton/upright-mantle.ts`).
- Feet are still set directly when a body is put somewhere (spawn) and at the hand over after getting up.

**Work:** one course for every body: push off by the planted limbs, flight, righting, reaching, touch down, absorbing or
tumble. Timing, strength and limbs are data; the humanoid's mantle stays an addition.

**Push off, one for all (M27):** the limbs planted at release, or planting next, are the push limbs; no timer before it,
the gait runs on. From a stand all legs push; running, one leg or one group does while the others swing on. Holding the
key bends the stance limbs deeper step by step; the gait does not stop. Front and hind limbs (`isFront`, front half of
the leg pairs rounded up, spiders included) never push alike: per group, as data, how far it bends, when it starts to
push, how hard and how long, and which lands first. The speed of the center of mass and the spin come from where and how
long the push limbs push; an aimed jump chooses the push that reaches the target.

**Flight and righting (M25):** the center of mass flies a ballistic path; computed, like walking, not a ragdoll (to be
confirmed, see open points). The spin stays as the push left it. The body moves its parts within their joint ranges and
at a limited speed, and its turning is computed from them: what one part swings one way turns the rest the other way, and
drawing in or stretching out speeds up or slows the spin. Means, as the body has them: tail swung against the roll or
pitch; spine bent and twisted so that front and hind half turn in turn (cat); pairs drawn in and stretched out in
alternation; arms circling and legs swung (human). Orientation is only ever the result.
**Where it cannot turn itself:** a human or a tailless, stiff, short body turns only a little, a spider's light legs turn
its heavy body slowly, and in a short fall nobody turns far. No silk thread, no air drag, no hidden helping turn: it
lands as it comes.

**Touch down:** the legs reach along the path toward where they will meet ground; each foot is planted when it arrives,
none is placed. The legs brake the speed and spin within their reach and strength (`absorber`); above the landing limit
it tumbles and hands over to the ragdoll with its speed and spin.

**Work, in slices of at most ten minutes**, each ending with its check:

| # | Slice | Check |
|---|---|---|
| 1 | Humanoid: measure at take-off which feet are planted, and how far feet move in one tick at take-off and touch down | numbers noted, shows the jumps |
| 2 | Humanoid: push off at the next footfall by the planted leg, no timer, gait running on | test: a planted foot at take-off from walk and run |
| 3 | Humanoid: speed from the push limbs, the other leg swings on; drop the both-feet tuck | no foot moves faster than a swing |
| 4 | Humanoid: touch down foot by foot, gait phase taken from the foot that landed | no placed foot, running goes on |
| 5 | Shared module for push off from planted limbs; humanoid uses it | unit test of the module |
| 6 | Tiger on the shared push off | as 2, hind paws push last |
| 7 | Shared tumble rule: one landing limit for jumps and falls, derived from the legs | unit test, too hard jump tumbles |
| 8 | Shared body in the air: spin, mass and inertia from `LimbBody` | test: spin kept, limb swing turns the rest |
| 9 | Tiger righting by tail | test: from a tilted drop, less tilt at touch down |
| 10 | Tiger righting by spine and pairs | test: from its back, high enough, lands on its feet |
| 11 | Shared touch down, absorbing; tiger | landing on flat and slope |
| 12 | Humanoid righting by arms and legs | a small tilt is taken out, a large one is not |
| 13 | Wolf spider on push off and air body | as 2 and 9 |
| 14 | All other animals, one at a time | the same tests each |
| 15 | Delete orientation blends, old timers | nothing unused left |

**Done when:** jump on the spot, walking and running jump, jump to wall, drop tilted and from its back, fall from height
and landing on a slope pass for every animal from one module; nothing blends a pose or an orientation.
**Risks:** tuned leaps and landings change; aimed jumps get less exact when the push decides the speed (the planner must
ask what the limbs can give); waiting for a footfall may feel late (M2); righting may look frantic or too weak; blended
getting up after a tumble stays until stage 7.
**Depends on:** 4 for the shared trunk; slices 1 to 4 only touch the humanoid and can come first.
**Trial:** humanoid for the push off, tiger for righting and landing (proposed).

### 6. Climbing as walking on steep ground, plus grip
**State:** arthropods climb by walking; four paws use the walk with their own climbing speed and paw order; the humanoid
has its own climb and mantle, with feet and climbing hands moved by the step planner. Climbing speeds were raised and accepted by the user (values:
`shared/skeleton/*-motion.ts`, `tiger-mover.ts`); keep them.
**Work:** one walk on any surface; grip (closing hands, paws, claws) as an ability in the data.
**Done when:** floor, wall, ceiling and edges are one walk for every animal that can climb, and no climbing speed is
lost.
**Risks:** faster tiger paws jittered and failed the way under the ceiling. **Depends on:** 2, 4. **Trial:** tiger
(proposed).

### 7. Getting up by muscles for all
Design and get-up order: [GETTING_UP.md](GETTING_UP.md).
**State:** one rule by muscles for every body (`get-up.ts`) turns it over, `takeover.ts` raises it; the blended systems
are deleted. Not shown for every body and lie; open list in GETTING_UP.md. An unmerged branch (`feat/get-up-simple`)
decides by position alone instead of searched sequences, and reports bodies that then do not get up.
**Done when:** every animal gets up from a fixed set of lies (flat, slope, bumps) by its own limbs only, and nothing
moves at the hand over.
**Depends on:** 1, 3. **Trial:** wolf spider and tiger.

### 8. Delete the old systems
**State:** all old paths are live.
**Work:** remove the replaced footworks, look aheads, trunks, jumps and contact
checks.
**Done when:** each task of the table has one module, and no unused one is left.
**Risks:** behavior that only the old code had gets lost; compare by the tests first.
**Depends on:** 2 to 7.

## Next steps
In order; each row is one slice of at most ten minutes of work or one decision. The check of a slice is agreed before it
is written (see Tests). "User" rows block what follows them in the same block.

| # | Stage | Step | Who |
|---|---|---|---|
| A1 | 7 | Keep or drop `feat/get-up-simple` | user |
| A2 | all | Judge in the demo: foot lift-off, breathing, jumps, getting up | user |
| A3 | 7 | One table test: every body from belly, back and side; record who fails | code |
| B1 | 3 | Decide tolerance, accepted cost and the two landing checks that conflict with M23 | user |
| B2 | 3 | Trial animal: jump and fall through the resolver | code |
| B3 | 3 | Trial animal: landing and climbing | code |
| B4 | 3 | Trial animal: getting up, limp, hand-over, laying on the back | code |
| B5 | 3 | Skeleton trunks and limbs through the resolver, walking first | code |
| B6 | 3 | Self and other bodies; then all animals; remove replaced checks | code, several slices |
| C1 | 2 | Four paws: neighbors never lift together, also turning | code |
| C2 | 2 | Climbing lifts one paw at a time | code |
| C3 | 2 | Step rate of the other arthropods; legs do not cross | code, judged by user |
| C4 | 1 | Range check hands, feet, toes, shoulder blade; narrow wide ranges, gecko first | code, judged by user |
| D1 | 4 | One look ahead report from `perception.ts`, used by the tiger | code |
| D2 | 4 | One steering with braking distance, tiger | code, judged by user |
| D3 | 4 | One trunk following the planted feet, tiger | code, judged by user |
| D4 | 4 | Other animals one at a time, the humanoid last; one idle behavior | code, one slice each |
| E1 | 5 | No foot jumps at push off and touch down (skipped checks) | code |
| E2 | 5 | Decide the open points of flight and landing below | user |
| E3 | 5 | Landing limit, righting by tail and spine: prove per animal | code |
| F1 | 6 | Grip as data of the body | code |
| F2 | 6 | Humanoid climbs by the shared walk; climbing speeds stay | code, judged by user |
| G1 | 8 | Delete what stages 4 to 6 replaced | code |

Block A can start at once. C does not wait for B. D needs B and C, then E, F, G.

## Open points
| Point | Where |
|---|---|
| Stage 5: flight with computed spin (proposed) or the whole body in the physics world with muscles | stage 5 |
| Stage 5: a body that could not turn in time and meets the ground with its back or side, but softly: tumble, or catch itself | M26 |
| Stage 5: landing limit derived from leg length and strength (proposed) or a chosen value per animal | stage 5 |
| A sideways climbing check got looser (more time to reach the top) with the calmer wolf spider; a smaller stride was not tried | `sideways.test.ts` |
| The limp test of the banded centipede failed once, not reproduced; a timeout under load is only a guess | `creature-ragdoll.test.ts` |
| Checks skipped as not met (reason at each): neighbors lifting together, climbing paw by paw, humanoid thin wall and resting feet, joints out of range (gecko, humanoid), trees (cockchafer, scifi mantis), foot speed at push off and touch down | search the tests for `not met` |
| Living ranges still wider than anatomy: chimpanzee shoulder twist (full circle) and elbow, gecko hip and shoulder twist, tiger elbow, others less so | `shared/skeleton/` |
| Narrowed ranges were measured on the limb motion runs only; other movements are not recorded | `skeleton/limb-range.test.ts` |
| Hands, feet, toes, shoulder blade are not range checked | `skeleton/` |
| A creature's `LimbBody` is described alive too (`describeCreature`), but only its ragdoll and volume read it | `creature-ragdoll.ts` |
| Not judged by eye: foot lift-off change for all arthropods, breathing and head turning, the humanoid's turn-over | demo |
| Step rate of arthropods other than the wolf spider | `shared/` presets |
| M23 asks for other bodies too; the non-goals exclude pushing dynamic bodies | [REQUIREMENTS.md](REQUIREMENTS.md) |
| Tolerance of stage 3 (10 mm used by `resolver.test.ts`, not agreed) and accepted cost | stage 3 |
| Two landing checks of `landing.test.ts` conflict with M23: they pass only because the legs may end inside rocks | stage 3, step 4 |

## Tests
- What is tested is agreed with the user before new tests or long measuring runs; a delegated task takes at most ten
  minutes.
- Meaningful, targeted and fast: shared behavior is tested once on the shared module, per animal only where animals
  differ; a run is simulated once and judged for every question.
- How long a run takes is derived from the animal's speed, so a tuned speed does not weaken a check.
- A requirement not yet met stays visible as a skipped test.
- The turn-over test over many starts is the slowest file and sets the wall time.

## Noted, not started

- Scorpion tails move to the spine chain of the skeleton tails, with colliders and awareness (M28). Today they are kit
  appendages (`shared/presets.ts`, `shared/scifi-bugs.ts`).
