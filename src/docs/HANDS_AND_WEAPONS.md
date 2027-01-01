# Hands: holding weapons, aiming, carrying a crate

Status: **plan**, not built. Covers M22, under M17, M23 and M24 ([REQUIREMENTS.md](REQUIREMENTS.md)).
The humanoid walks, runs and aims with pistol, rifle/MG or rocket launcher, or carries a crate with both hands.

## Where we are

**Usable**
- IK: `core/ik.ts` (`solveLimb`: two bones with a pole, then CCD within joint ranges), used by legs and by climbing arms.
- Planted-foot walking and running (`core/skeleton/walk.ts`), upright on the hind legs too (`two-legs.ts`).
- A skeleton with shoulder blades, forearm twist and jointed fingers; digit curl in `core/skeleton/grasp.ts`.
- Ragdoll with joint motors: `core/skeleton/skeleton-ragdoll.ts`.
- In the game `Starship-troopers`: weapon models with positions of grips, sight and muzzle, a sway spring
  (`src/player/sway.ts`), recoil and reload motion.

**Missing**
- The humanoid holds a stand-in pistol, machine gun or rocket launcher with iron sights (the long ones resting on a body anchor) standing, ready or aimed, and looks through them in first and third person (demo: weapon buttons or key E, right button aims): data in `shared/holdable.ts`, aim, trunk and head in
  `core/skeleton/grip-pose.ts`, the arms through `solveArm` (`core/ik.ts`). A pistol lies in the main hand, a long weapon on its body anchor.
  The spine is not in the solve. Only the human can turn a hand freely: the others have neither forearm twist nor
  sideways wrist in their joint ranges.
- The free source gets its hand targets from a shape in joint angles (`core/skeleton/arm-free.ts`).
- Facing the view, moving any way and the third and first person cameras exist (V); aiming does not yet.
- No center of mass, no load.
- Weapons have no mass and no named anchor points; the first-person hands are baked into the models.
- No crate anywhere.
- The shoulder joint sits at the end of the blade: the offset the skeleton definition gives the upper arm is dropped
  while the figure lives.
- Living figures have no physics bodies; physics starts when they go limp.
- The penetration resolver does not cover the humanoid yet ([UNIFICATION.md](UNIFICATION.md)).

## Method

| Option | Verdict |
|---|---|
| Extend the own IK: weapon first, analytic arms, spine distribution, springs for weight and recoil | **Recommended**: exact grips, cheap, testable, one IK (M24) |
| Full-body position based dynamics | Unifies balance and recoil, but aim accuracy depends on stiffness; tuning is hard; a second system beside the gait |
| Active ragdoll with motors all the time | Balancing without a learned controller is the hard part; costly for many soldiers |
| Libraries (three.js `CCDIKSolver`, Jolt, Rapier motors as solver) | No gain for the living figure; Rapier stays for limp bodies |

"Physics-supported" here means: what is held is a mass on damped springs that takes impulses (steps, recoil, hits),
the load moves the center of mass and with it lean and steps, and death or a hard hit hands over to the ragdoll with
the current velocities. The body is **not** fully simulated while it stands.

## One owner per arm (first, before anything is held)

One module owns shoulder blade, upper arm, forearm, hand and digits of every backboned animal. Each tick exactly one
**source** gives a **hand target**: place, orientation, side of the elbow, shape of the digits.

| Source | Hand target |
|---|---|
| ground | the planted or swinging paw, on floor, wall or ceiling |
| free | hanging, swinging with the stride, leaping, gait style |
| grip | a grip frame of what is held |

One solve takes the arm there within its joint ranges. A change of source moves the **target** at a limited speed; no
pose or joint angle is mixed. Rearing up or coming down, an arm is free once its hanging hand is clear of the floor;
reared up, a hand that would reach into the floor stays on it (`arm-travel.ts`, `arm-pose.ts`). The other writers of the arm are removed, not kept beside it. Trunk and head stay as they
are until the weapon needs them (stage 4).

## Order of one tick

1. **Intent:** aim target, travel direction and speed, held thing.
2. **Feet and pelvis:** the existing walker; facing comes from the aim, travel from the input.
3. **Held thing:** its place from the body's anchor (shoulder, eyes, chest) and the aim line, moved by its springs.
4. **Trunk:** yaw and pitch shared between pelvis, lower back, chest, shoulder blades and neck, within joint ranges.
5. **Arms:** each takes the hand target of its source; the forearm carries the twist.
6. **Correction:** hand cannot reach: the shoulder blade swings toward it. A joint over its range: elbow swivel. What
   is then still missing: trunk, last the held thing. Few fixed passes.
7. **Fingers** close onto the grip; the index finger to the trigger.
8. **Head:** brings the aiming eye onto the sight line.

The hand never leads the weapon. The shot leaves the drawn muzzle towards the point the sight is on.

## Seeing through the sights

- **First person:** the camera is the aiming eye of the drawn figure; its own arms and weapon are what is seen, no
  second set of hands. Aiming brings the weapon up until the sight line runs through the eye, and narrows the view.
- **Third person:** the camera moves in over the shoulder; the crosshair is the point the sight line hits.
- Iron sights and an optic are data of the holdable (sight line, eye distance, narrowing of the view).
- Recoil and sway move the weapon; the view follows the head, never the weapon directly.

## Holdable: one description for everything held

The kit knows no weapon by name. The game (and the demo) hands in data:

| Field | Meaning |
|---|---|
| mass, center of mass | drives springs, lean and pace |
| grip frames | where each hand lies, and which hand is the main one |
| body anchor | what rests where: shoulder pocket, top of the shoulder, none |
| sight line, eye distance | what the eye looks along |
| muzzle | where shots start |
| carry styles | relaxed, ready, aimed: anchor and aim of each |
| volume | for M23 |

A style change only changes the **targets**; the springs carry the weapon there. No pose is mixed.

## The four cases

- **Pistol:** both arms nearly straight, chest towards the target, support hand wraps the firing hand, sights at eye
  height. Relaxed: one hand, the arm swings with the gait.
- **Rifle/MG:** stock in the shoulder pocket, cheek on the stock, body turned slightly off the target, support hand
  under the fore end. Running: across the chest, muzzle down.
- **Rocket launcher:** tube on top of the shoulder, both hands on the two grips, eye beside the sight, limited trunk
  pitch, free space behind the tube checked before firing.
- **Crate:** walk up and place the feet, go down with the legs and a straight back, hands on the sides, stand up. It
  counts as held only when both hands have arrived. Carried: lean back, shorter and slower steps. Put down the same
  way; on a fall it becomes a free body.

## Moving while aiming

- Built: facing and travel are separate (`app/armed-input.ts`). Standing, the body keeps after the aim with real steps,
  sooner and faster than unarmed (`core/skeleton/walk.ts`). Walking any way and ducked, the grips and sights hold.
  Sprinting turns where it goes and lowers the weapon; aiming walks.
- Held ready as much as aimed, the barrel points at the target: a shot goes where one looks.
- What is held swings on springs (`core/skeleton/weapon-spring.ts`): steps, turns and recoil move it, the view does not.
  Trigger and magazine: `app/fire-control.ts`; a shot leaves the muzzle for what the sights show (`app/shooting.ts`);
  the hand changes the magazine (`core/skeleton/reload.ts`).
- Open: no sounds yet; a long bob is not filtered out, the springs only give with it. Mass does not yet move the
  body's balance (stage 9).
- Jumping, climbing, ledges and getting up need free hands: the weapon goes to a sling or holster, or is dropped.

## The crate

- Built (`core/skeleton/carry.ts`, demo `app/crate-task.ts`, key Q): walk up, back bent and hips low, a hand on each
  side, up, carried at a slower pace, set down, let go. The body is as deep as the crate is low, and the hips give way
  so that body and load stay over the feet. In no hands it falls.
- In no hands it is a rigid body (`app/loose-thing.ts`): it falls, lies and can be stepped on. It turns about the
  vertical only, so it stays liftable; it does not tip over.

## Let go, slung, kept out

- Limp, what has no sling falls (the pistol) and lies until the weapon is chosen anew; what has one stays on it.
- A long weapon put away hangs across the back (`core/skeleton/sling.ts`). No strap is drawn yet.
- Held weapons and forearms stay out of trunk and head in every aim (`core/skeleton/held-clearance.test.ts`); the
  boxes drawn and measured are the same (`shared/holdable-shape.ts`).
- Open: held and slung things are not kept out of the world.

## The rifle: true size

The rifle has the size of a real heavy machine gun, in the game's one model (`src/player/view-model.ts`), so the
third-person figure takes it as it is. Butt to the first-person support hand is still long for the humanoid's arm
(`shared/skeleton/humanoid.ts`): the third-person support grip lies further back, at the rear of the shroud.
Reach is measured in stage 6; if it fails, the rifle is carried at the hip.

## To decide before building

1. Do springs that carry a weapon from one target to the next satisfy "no fake animation"? (Assumed yes.)
2. Right-handed only at first? (Assumed yes; the models are built so.)
3. Weapon switching: visible holster and sling, or only later? (Assumed later.)
4. Reload: the game's motion is a fixed timeline. As a path of hand targets to real magazine points, interruptible?
   (Assumed yes.)
5. Crate in the kit and demo only, or also in the game? (Assumed kit and demo first.)
6. Iron sights first, optics as data later? (Assumed yes.)

## Stages

Each stage is shown in the demo with debug lines (hand targets, sight line, grip frames, center of mass) and judged
before the next starts.

| Stage | Content | Done when |
|---|---|---|
| 1 | Untangle: hand target and source; ground source taken out of the leg pose | all animals walk, gallop and climb as before |
| 2 | Untangle: free source replaces standing posture, arm swing and style for the arms; old writers deleted | one place writes the arms; rearing up moves hands, mixes nothing |
| 3 | Hand orientation and shoulder blade in the solve; hand and blade range checked | a hand reaches a frame within its ranges |
| 4 | Holdable data, demo stand-ins, grip source; pistol standing; trunk, head and eye | hands stay on their grips over the whole aim range |
| 5 | Seeing through the sights, first and third person | sight line, eye and crosshair agree |
| 6 | Rifle/MG and rocket launcher, their carry styles | each anchor rests, sight reachable |
| 7 | Facing apart from travel; walk, run, duck, turn on the spot with a weapon | feet stay planted, sight stays on the target |
| 8 | Shooting, springs, recoil, sway, reload | a shot hits what the sight shows |
| 9 | Center of mass, load, crate: pick up, carry, put down | crate never floats or enters the body |
| 10 | No penetration for arms and held things; drop on limp; sling | M23 measure holds with things in hand |
| 11 | Take the kit into the game (`scripts/sync-spider.mjs` there copies no skeleton yet) | a soldier holds its weapon in the game |

### Untangling, in slices of at most ten minutes

| # | Slice | Check |
|---|---|---|
| 1 | Vocabulary; record where every hand is over walk, gallop, climb, upright, leap, style | recording of all animals |
| 2 | Arm module with the ground source, used by the leg pose's front legs | hands as recorded |
| 3 | Free source: hanging and standing still | hands as recorded |
| 4 | Free source: swing of walking and running, gait style | hands as recorded |
| 5 | Free source: gathering and leaping | hands as recorded |
| 6 | Rearing up and coming down: the target travels | no hand moves faster than its limit |
| 7 | Delete the old arm writers | existing tests pass |

The slices are done; the recording they were checked against is removed.

**Tests** (to be agreed first): per weapon over a few aim angles and gaits, numbers for grip error, sight error and
joint ranges. No long runs.

## Risks

- Shoulder and wrist looking natural is the main effort.
- Grips out of reach for some aim angles; measure it from stage 4 on.
- Jittering aim from the steps; filter at the weapon anchor.
- [GAIT_STYLE.md](GAIT_STYLE.md) changes the same arm and trunk code: build one after the other, not side by side.
- Cost per soldier is unmeasured; measure in stage 7 ([PERFORMANCE.md](PERFORMANCE.md)), drop fingers far away.

## Vocabulary to add

`hand target`, `arm source` with stage 1; `holdable`, `grip frame`, `body anchor`, `sight line`, `aim target`,
`carry style`, `load` with stage 4. Taken already, do not reuse: `aim` (pointer point), `grip` (adhesion), `hold` (spot
on a climbing face).

## Sources

- [Simple and stable PD control](https://www.cc.gatech.edu/%7Eturk/my_papers/stable_pd.pdf), [SIMBICON](https://www.cs.ubc.ca/~van/papers/2007-siggraph-simbicon.pdf) (balance)
- [Small steps in physics simulation](https://diglib.eg.org/handle/10.1145/3309486-3340247), [Position based rigid bodies](https://matthias-research.github.io/pages/publications/PBDBodies.pdf)
- [Unreal full-body IK](https://dev.epicgames.com/documentation/unreal-engine/control-rig-full-body-ik-in-unreal-engine) (limits, stiffness, preferred angles)

The recommendation is a synthesis; no published work compares exactly this case.
