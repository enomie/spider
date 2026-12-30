# Hands: holding weapons, aiming, carrying a crate

Status: **plan**, not built. Covers M22, under M17, M23 and M24 ([REQUIREMENTS.md](REQUIREMENTS.md)).
The humanoid walks, runs and aims with pistol, rifle/MG or rocket launcher, or carries a crate with both hands.

## Where we are

**Usable**
- IK: `core/ik.ts` (`solveLimb`: two bones with a pole, then CCD within joint ranges), used by legs and by climbing arms.
- Planted-foot walking and running (`core/skeleton/upright-walk.ts`, `upright-pose.ts`).
- A skeleton with shoulder blades, forearm twist and jointed fingers; digit curl in `core/skeleton/grasp.ts`.
- A hand on a planned path: `core/skeleton/upright-hold.ts`.
- Ragdoll with joint motors: `core/skeleton/skeleton-ragdoll.ts`.
- In the game `Starship-troopers`: weapon models with positions of grips, sight and muzzle, a sway spring
  (`src/player/sway.ts`), recoil and reload motion.

**Missing**
- IK reaches a position only: no hand orientation, no shoulder blade or spine in the solve.
- Walking arms are joint angles from the foot distance, not targets.
- The humanoid always faces where it moves: no strafing, no walking backwards. **This blocks aiming on the move.**
- No center of mass, no load.
- Weapons have no mass and no named anchor points; the first-person hands are baked into the models.
- No crate anywhere.
- Living figures have no physics bodies; physics starts when they go limp.
- The penetration resolver does not cover the humanoid yet ([UNIFICATION.md](UNIFICATION.md)).

**Not to be copied:** the climbing arms lerp between swing pose and grip (`core/skeleton/upright-arms.ts`), against M17.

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

## Order of one tick

1. **Intent:** aim target, travel direction and speed, held thing.
2. **Feet and pelvis:** the existing walker; facing comes from the aim, travel from the input.
3. **Held thing:** its place from the body's anchor (shoulder, eyes, chest) and the aim line, moved by its springs.
4. **Trunk:** yaw and pitch shared between pelvis, lower back, chest, shoulder blades and neck, within joint ranges.
5. **Arms:** each hand goes to a grip frame (position and orientation); elbow by pole; forearm carries the twist.
6. **Correction:** hand cannot reach or wrist over its range: first shoulder blade, then elbow, trunk, last the held
   thing. Few fixed passes.
7. **Fingers** curl onto the grip; the index finger to the trigger.
8. **Head:** brings the aiming eye onto the sight line.

The hand never leads the weapon. The shot leaves the drawn muzzle towards the point the sight is on.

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

- Facing and travel are separate; footwork plans sideways and backward steps, legs never cross (M20).
- Trunk over its yaw range while standing: real steps turn the feet.
- The weapon anchor filters the pelvis bob, so the sight stays calm while the body moves.
- Sprinting lowers the weapon; aiming limits the pace.
- Jumping, climbing, ledges and getting up need free hands: the weapon goes to a sling or holster, or is dropped.

## Open: the rifle does not fit the body

The rifle model (`src/player/weapon-models/rifle.ts`, scale in `view-model.ts`, both in the game) is about as long as
the humanoid is tall (`shared/skeleton/humanoid.ts`). With the butt in the shoulder, the support hand cannot reach
the shroud. Choices:

| Choice | Effect |
|---|---|
| **A** (recommended): a third-person model at true size, first-person view unchanged | shouldered and aimed like a real rifle |
| **B:** carry it as a heavy MG at the hip, aimed from there | keeps the size, no sight picture |
| **C:** shorten the model everywhere | changes the look in first person |

## To decide before building

1. Rifle: A, B or C?
2. Do springs that carry a weapon from one target to the next satisfy "no fake animation"? (Assumed yes.)
3. Right-handed only at first? (Assumed yes; the models are built so.)
4. Weapon switching: visible holster and sling, or only later? (Assumed later.)
5. Reload: the game's motion is a fixed timeline. As a path of hand targets to real magazine points, interruptible?
   (Assumed yes.)
6. Crate in the kit and demo only, or also in the game? (Assumed kit and demo first.)

## Stages

Each stage is shown in the demo with debug lines (sight line, grip frames, center of mass) before the next starts.

| Stage | Content | Done when |
|---|---|---|
| 0 | Vocabulary, holdable data, demo stand-ins for three weapons and crate | terms agreed, shapes visible |
| 1 | Hand orientation in `core/ik.ts`; pistol standing: place, both hands, fingers | hands stay on their grips over the whole aim range |
| 2 | Trunk, shoulder blades, head and eye; rifle and launcher standing | sight on the target, joints in range |
| 3 | Facing apart from travel; walk and run with a weapon; turning on the spot | feet stay planted, sight stays on the target |
| 4 | Springs, recoil, sway (reusing the game's), muzzle and shot agree | a shot hits what the sight shows |
| 5 | Center of mass, load, crate: pick up, carry, put down | crate never floats or enters the body |
| 6 | No penetration for held things; drop on limp; sling and reload | M23 measure holds with things in hand |
| 7 | Take the kit into the game (`scripts/sync-spider.mjs` there copies no skeleton yet) | a soldier holds its weapon in the game |

**Tests** (to be agreed first): per weapon over a few aim angles and gaits, numbers for grip error, sight error and
joint ranges. No long runs.

## Risks

- Shoulder and wrist looking natural is the main effort.
- Grips out of reach for some aim angles; measure it from stage 1 on.
- Jittering aim from the steps; filter at the weapon anchor.
- [GAIT_STYLE.md](GAIT_STYLE.md) changes the same arm and trunk code: build one after the other, not side by side.
- Cost per soldier is unmeasured; measure in stage 3 ([PERFORMANCE.md](PERFORMANCE.md)), drop fingers far away.

## Vocabulary to add in stage 0

`holdable`, `grip frame`, `body anchor`, `sight line`, `aim target`, `carry style`, `load`. Taken already, do not
reuse: `aim` (pointer point), `grip` (adhesion), `hold` (spot on a climbing face).

## Sources

- [Simple and stable PD control](https://www.cc.gatech.edu/%7Eturk/my_papers/stable_pd.pdf), [SIMBICON](https://www.cs.ubc.ca/~van/papers/2007-siggraph-simbicon.pdf) (balance)
- [Small steps in physics simulation](https://diglib.eg.org/handle/10.1145/3309486-3340247), [Position based rigid bodies](https://matthias-research.github.io/pages/publications/PBDBodies.pdf)
- [Unreal full-body IK](https://dev.epicgames.com/documentation/unreal-engine/control-rig-full-body-ik-in-unreal-engine) (limits, stiffness, preferred angles)

The recommendation is a synthesis; no published work compares exactly this case.
