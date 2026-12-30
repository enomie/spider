# Plan: skeleton animals

Purpose: the vertebrates and the humanoid: what they do, their skeleton, movement and milestones. Read before changing
`core/skeleton/`. Status: **partly built**; merging with the arthropods is planned in [UNIFICATION.md](UNIFICATION.md).

| Animal | Does | Open |
|---|---|---|
| Tiger | walks, trots, gallops, leaps, climbs walls, ceilings and trunks | branches; milestones below |
| Gecko | trots on sprawled legs with a winding trunk, climbs | ceilings not tried; flicking pauses, spreading toes, debug view |
| Chimpanzee | walks on its knuckles | grasping around thin wood, walking upright, swinging from hand to hand; leaps are still the tiger's |
| Humanoid | walks, runs, jumps and falls upright over slopes, stairs and low obstacles (`core/skeleton/upright.ts`, `core/skeleton/upright-leap.ts`), pulls itself up onto ledges and over thin walls with Space (`core/skeleton/upright-mantle.ts`), climbs high walls and trunks (`core/skeleton/upright-climb.ts`); standing, breathes, looks around and moves its tail if it has one (`core/skeleton/idle.ts`, used by all skeleton animals) | ducking, running, jumping, idle motion |

All are in the dropdown of the demo and are posed by sliders in the side panel. The tiger led the way: milestones 0 to 5
are done (back motion: `core/skeleton/back.ts`; gaits: `shared/skeleton/tiger-gaits.ts`; jumps: `core/jump.ts` of the kit), and of
milestone 6 walls, ceilings and trunks. Cat references: [REFERENCES.md](REFERENCES.md).

## Goal
Vertebrates on their own skeleton (`core/skeleton/`, `shared/skeleton/`, `render/skeleton/`) that move over the existing terrain with a
visibly working back. The tiger is the reference for later animals (horse, elephant, humanoid).

Movement, IK and body description are to be one with the arthropods (M21, M24).

## Reuse and new
| Reuse | New |
|---|---|
| Terrain, forest, sky, stage | Skeleton definition |
| Surface queries, gait timing, jump path | Body path, footwork, spine |
| Gait phases and cadence | Animation layers |
| Tree colliders, breaking wood, losing hold | Ragdoll |
| Aiming, shooting, keyboard, i18n, menu | Skin and rendering |

## Skeleton
One skeleton for animation and ragdoll. Every bone gets shape, mass, joint limits and a place to be severed from the
first milestone on. Small bones may be merged for the ragdoll.

| Area | Bones | Joints |
|---|---|---|
| Trunk | pelvis, lower back, chest | ball, tight limits |
| Neck and head | neck (a chain, number adjustable), skull, lower jaw | ball; jaw hinge |
| Front legs | shoulder blade, upper arm, forearm, metacarpus, toes with tips, thumb | blade slides; shoulder ball; hinges below |
| Hind legs | thigh, shank, metatarsus, toes with tips, thumb | hip ball; hinges below |
| Tail | chain of links | ball, loose |
| Ears | one per side | ball, for posing and animation |
| Eyes | one per side | ball, for looking around |
| Tongue | animation only | none |

### Ragdoll approach
One Rapier joint per joint of the skeleton. Hinges use the public joint ranges. Ball joints get their ranges through
Rapier's internal joint set, with a motor that acts while a range is exceeded, and the ragdoll runs in smaller time
steps than the game. What this relies on is pinned down in `ball-joint.test.ts`.

The ragdoll knows no creature (`core/ragdoll.ts`); `core/skeleton/skeleton-ragdoll.ts` hands it a skeleton. It starts from
the pose and speed of the motion, carries the smallest segments rigidly, and its parts do not collide with each other.
Every animal here goes limp by key (`main.ts`) or after a hard fall (`limpSpeed` in its motion). A joint that only
bends and twists, as the humanoid's forearm, keeps its twist. The creatures of the kit go limp through `core/creature-ragdoll.ts`, which writes the ragdoll back into their pose.
Getting up still blends from the lying pose through key poses (`core/rise.ts`), against M17; to be replaced
([GETTING_UP.md](GETTING_UP.md)). Four legged ones are brought onto the belly and
push up (`core/skeleton/quadruped-rise.ts`). The humanoid pushes itself up, turning onto its belly first only from its back
(`isOnBack` in `core/posture.ts`), then goes through a squat (`core/skeleton/upright-rise.ts`). The creatures of the kit roll over one body node after the other
(`core/creature-ragdoll.ts`); with too few legs they stay lying.

## Motion layers
1. Locomotion: standing, walk, trot, gallop, jump, landing, climbing. Places the paws.
2. Posture and style: upright, crouched, stalking, tired. Shapes back, height, head and tail.
3. Idle: breathing, shifting weight, looking around, tail, ears. At irregular intervals.
4. Actions: hiss, paw strike, bite, stretch, lie down. Take over only the parts they need.
5. Damage: changes all other layers.

Animations are goals (paw target, back curve, head direction) solved by IK, not fixed joint angles. They start as
code and sliders; the data format must allow a pose editor later.

## Moving and climbing
The movement knows no animal: each one hands it a skeleton and its motion (`shared/skeleton/animal-motion.ts`, gathered per
animal in `shared/skeleton/*-motion.ts`).

- Skeletons: `shared/skeleton/tiger.ts`, `shared/skeleton/gecko.ts`, `shared/skeleton/chimpanzee.ts`, `shared/skeleton/humanoid.ts`; digits in `shared/skeleton/digits.ts`. A segment can
  be splayed out to its side, for sprawled legs, fanned toes and a thumb.
- A small animal moves magnified (`core/skeleton/magnified.ts`), so no length in the movement changes.
- A walking ape steps in diagonal sequence.
- Climbing, each keeps its trunk close to the surface with elbows and knees turned out (`climbClearance`,
  `climbSprawl` of its mover), and every pad, finger and toe reaches ahead and closes until it touches
  (`core/skeleton/grasp.ts`; guarded by `core/skeleton/climbing.test.ts`). Only the drawing moves closer: where paws go is
  unchanged.

A vertebrate is long against what it walks over, so it does not run on the creature core of the spiders, which carries a
creature as one point. Floor, walls, ceilings, edges and trunks are still one walk; on steep ground it has its own
speed and paw order. Values: the mover settings of each animal.

- `core/skeleton/body-path.ts`: the shoulders lead over the surfaces, turning up early before a wall and wrapping around outer
  edges; the hips follow their trail. What is low it walks over, what is high and broad it climbs.
- `core/skeleton/footwork.ts`: a planted paw is within reach and has a surface under it; on steep surfaces one paw at a time, a
  pair when fast. It steps once per gait cycle, early if the leg runs out of reach.
- `core/skeleton/locomotion.ts` wires its parts: walking (`walk.ts`), leaping and falling (`flight.ts`) and posing the
  skeleton (`skeleton-pose.ts`). `upright.ts` is split the same way into `upright-*.ts`.
- What any limb needs is apart: `core/skeleton/limbs.ts` (laying and swinging bones), `core/skeleton/living-limbs.ts`
  (the shared IK), `core/skeleton/grasp.ts` (digits closing around what they hold).
- `core/skeleton/spine-chain.ts`: neck, head and tail hang on the trunk at their posed angles and give way to obstacles. It knows
  nothing of the tiger, so later animals (humanoid, ape, gecko) can use it. Parts listed with a spring there have
  weight (`shared/skeleton/quadruped-spine.ts`).

Smoothness, guarded by `core/skeleton/smooth.test.ts`: the movement follows the frame time; the body brakes before a paw it has
to wait for; digits, claws and the lie of a paw blend over; a paw lifts and lands without a jerk; the hips do not leap
where their trail has a corner.

A leap off a floor goes in order: push off with the forepaws up first, flight with the nose following it, forepaws down
first, then the hind paws (`shared/skeleton/quadruped-jump.ts`). Leaps off walls have no push off.

Open:
- Grasping branches and reaching for holds on purpose.
- The chest, belly and legs are not tested against obstacles.
- A climbing ability in the animal definition, once there is an animal that cannot climb.

## Milestones
| # | Milestone | Done when |
|---|---|---|
| 0 | Vocabulary, cat references for proportions and gaits, test of Rapier joint limits | the ragdoll approach is settled |
| 1 | Skeleton as plain data, drawn as sticks and balls, sliders | the tiger stands on the terrain in proportion |
| 2 | Standing and walk: IK for four legs, walking on toes, shoulder blades | it crosses hills without sliding paws |
| 3 | Spine: back curve, pelvis and shoulders rise and fall, steady head | the walk reads as a cat |
| 4 | Trot and gallop, smooth transitions, flight phase | the back flexes and stretches clearly |
| 5 | Jump and landing | it cushions the landing visibly |
| 6 | Climbing trees | it gets up a trunk onto a branch and down again |
| 7 | Idle and actions | it looks alive without input |
| 8 | Ragdoll from the running motion | it falls believably without jerking |
| 9 | Damage: severed limbs, limping, three-legged gait | it reacts sensibly to every loss |
| 10 | Skin, stripes, fur | it looks like a tiger |

After milestone 4 we decide whether the approach holds before going on.

## Known limits
- The trunk does not yet answer to which paws carry it: it glides, its rise and sway are a set wave.
- The step motion of the back calms down while turning, so the legs keep their reach.
- Trot and gallop keep the walk's footfall pattern (`legPhase`), only shorter stances and higher steps; the flight path is a smooth wave, not a ballistic arc.
- On a trunk the body stays upright however the wood leans.
- Forest branches thick enough to carry it are few and high up.
- The tail has weight in its turns only (it lags, swings past and sags); it does not feel being carried along or
  braked, the counterweight covers that. Moods of the tail are not there yet.

## Testing
`core/skeleton/test-bench.ts` measures where paws, trunk and head really are. Obstacles to jump onto and climb are a lane of
the course, to the side of the others (`world/test-obstacles.ts`, placed by `world/course.ts`). The tail works as a counterweight (`counter` in `shared/skeleton/quadruped-back.ts`).

## Assumptions
- Realistic style.
- Controls as for the spiders.
- Climbs walls, ceilings and trees like a spider.

## Risks and open points
- Smooth skin that bends and can be severed is expensive. Start with simple volumes per bone; real skin is its own
  decision.
- Ball joint ranges rest on internal Rapier calls; an update of Rapier can break them.
- Limbs of a ragdoll can pass through its own trunk.
