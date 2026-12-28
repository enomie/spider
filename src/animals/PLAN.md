# Plan: tiger

Status: milestones 0 to 5 done (back motion: `core/back.ts`; gaits: `shared/tiger-gaits.ts`; jumps: `core/jump.ts` of
the kit), and of milestone 6 walls, ceilings and trunks; branches are still open. The tiger walks on `animals.html`
(`core/locomotion.ts`) and can be posed by sliders while it stands. Cat references: [REFERENCES.md](REFERENCES.md).

## Goal
A tiger on its own page (`animals.html`, code in `src/animals/`) that moves over the existing terrain with a visibly
working back. It is the reference for later animals (horse, elephant, reptile, humanoid).

The spider code stays as it is, apart from targeted extensions covered by its tests.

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

## Motion layers
1. Locomotion: standing, walk, trot, gallop, jump, landing, climbing. Places the paws.
2. Posture and style: upright, crouched, stalking, tired. Shapes back, height, head and tail.
3. Idle: breathing, shifting weight, looking around, tail, ears. At irregular intervals.
4. Actions: hiss, paw strike, bite, stretch, lie down. Take over only the parts they need.
5. Damage: changes all other layers.

Animations are goals (paw target, back curve, head direction) solved by IK, not fixed joint angles. They start as
code and sliders; the data format must allow a pose editor later.

## Moving and climbing
The movement knows no animal: each one hands it a skeleton and its motion (`shared/animal-motion.ts`; the tiger:
`shared/tiger-motion.ts`). The animal page lets one pick the animal. The gecko (`shared/gecko.ts`, `shared/gecko-motion.ts`) walks and climbs
with the same movement: being small, it moves magnified (`core/magnified.ts`), so no length in the movement changes.
Its elbows and knees point out to the sides and its trunk winds. Open: flicking pauses, spreading toes, sticking to
ceilings has not been tried, no debug view for it.

The chimpanzee (`shared/chimpanzee.ts`, `shared/chimpanzee-motion.ts`) walks on its knuckles in diagonal sequence on
the same movement. Open: climbing with a grip, walking upright, swinging from hand to hand.

The tiger is long against what it walks over, so it does not run on the creature core of the spiders, which carries a
creature as one point. Floor, walls, ceilings, edges and trunks are still one walk, without a climbing mode. Values:
`shared/tiger-mover.ts`.

- `core/body-path.ts`: the shoulders lead over the surfaces, turning up early before a wall and wrapping around outer
  edges; the hips follow their trail. What is low it walks over, what is high and broad it climbs.
- `core/footwork.ts`: a planted paw is within reach and has a surface under it; on steep surfaces one paw at a time, a
  pair when fast.
- `core/locomotion.ts`: the skeleton over both.
- `core/spine-chain.ts`: neck, head and tail hang on the trunk at their posed angles and give way to obstacles. It knows
  nothing of the tiger, so later animals (humanoid, ape, gecko) can use it. Parts listed with a spring there have
  weight (`shared/tiger-spine.ts`).

A leap off a floor goes in order: push off with the forepaws up first, flight with the nose following it, forepaws down
first, then the hind paws (`shared/tiger-jump.ts`). Leaps off walls have no push off.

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
- The step motion of the back calms down while turning, so the legs keep their reach.
- The gallop footfall is not checked against a source; the flight path is a smooth wave, not a ballistic arc.
- On a trunk the body stays upright however the wood leans.
- Forest branches thick enough to carry it are few and high up.
- The tail has weight in its turns only (it lags, swings past and sags); it does not feel being carried along or
  braked, the counterweight covers that. Moods of the tail are not there yet.

## Testing
`core/test-bench.ts` measures where paws, trunk and head really are. Obstacles to jump onto and climb stand ahead of
the start (`world/test-obstacles.ts`). The tail works as a counterweight (`counter` in `shared/tiger-back.ts`).

## Assumptions
- Realistic style.
- Controls as for the spiders.
- Climbs walls, ceilings and trees like a spider.

## Risks and open points
- Smooth skin that bends and can be severed is expensive. Start with simple volumes per bone; real skin is its own
  decision.
- Ball joint ranges rest on internal Rapier calls; an update of Rapier can break them.
- In test falls single joints of a ragdoll still came to rest far outside their range (milestone 8).
- Moving spiders to the new skeleton is decided only once the tiger walks well.
