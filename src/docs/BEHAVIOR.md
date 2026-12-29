# Behavior and attacks: planning draft

Purpose: how creatures behave and attack, and what Swarmfront needs. Read before adding attacks or AI.

Status: planning. Only what [Already there](#already-there) names is built. Concerns all creatures. First game that
uses it: Swarmfront, with two sides: [Soldiers](#soldiers) and [Enemies](#enemies).

## Binding rules
From [REQUIREMENTS.md](REQUIREMENTS.md) (M17 to M24) and [CLAUDE.md](../../CLAUDE.md):
- No blended poses. A creature acts by its own legs and body.
- Behavior follows position: what it can do is read from how it stands or lies now. No fixed timeline.
- One system for all animals; they differ in data.

## Decided: how a strike moves
Like walking: the feet stay planted, the body shifts and the striking part is led to the aim point by IK. No key poses and
no blending between poses. Physics takes over when the creature is hit hard or loses its footing; then it goes limp.
If a strike looks weightless in the demo, that one gets muscles.

## Who does what
Attacking is optional; many creatures never attack.

| Level | Meaning | Where |
|---|---|---|
| Can | Which actions and attacks the body has, possibly none | Creature definition (kit) |
| Wants | Temperament: peaceful, shy, defensive, aggressive | Game, may differ per level |
| Does | What it is doing right now | Game |

| Kit (here) | Game |
|---|---|
| Motions, aiming, reporting what happens and where the striking part is | Choosing the behavior and the target |
| Telling what the body can do right now | Senses, AI, way finding, groups |
| Going limp and getting up | Hit test, damage, death, cooldowns |
| Events for sound and effects | Playing them, networking |

## Already there
| Piece | Where |
|---|---|
| Looking at a point | `core/gaze.ts` |
| Raising pincers at something close (threat) | `core/creature/presentation.ts` |
| Jump with charging, aimed | `core/jump.ts`, `core/charge.ts` |
| IK for limbs | `core/ik.ts`, `core/reach.ts`, `core/leg-solver.ts` |
| Pincers, tails, chelicerae, jaws | appendages and skeletons in `shared/` |
| Severing legs | `core/severing.ts` |
| Hard impact, going limp | `core/impact.ts`, `core/ragdoll.ts` |

## Soldiers
The player and the NPC comrades. Humanoids of the kit; the player steers one, the game steers the NPCs.

| Behavior (NPCs) | Motion |
|---|---|
| Rest, idle | stand, sit, lean, shift weight, look around, check gear |
| On the move | patrol, follow, fetch, carry |
| Together | talk, gesture, help a wounded soldier up |
| In a fight | take cover, shoot, reload, warn, fall back |

- Weapons and hands: M22.
- Down: wounded, can be revived by comrades, else returns at the base.
- NPCs act on their own and stay near the player, use cover, cover each other and revive before attacking.
- The player has few calls: follow, hold, help.

## Enemies
Three kinds of spiders, built in this order (`shared/scifi-bugs.ts`):

| # | Enemy | Strikes with |
|---|---|---|
| 1 | SciFi warrior | impaling with the two blade arms; biting with the jaws when very close or once impaled |
| 2 | SciFi tanker | ramming with a run-up, stamping with the front legs |
| 3 | SciFi harvestman | stabbing from above with a front leg |

| Enemy | Role in the swarm | Fleeing |
|---|---|---|
| Warrior | attacks in groups | retreats when hurt and comes back |
| Tanker | breaks through, covers the others | never |
| Harvestman | comes from above or from farther away | early |

| Decision | |
|---|---|
| Number | A real swarm: near ones fully simulated, far ones simplified |
| Toughness | Every enemy takes several hits; body parts come off one by one |
| Touch | They block soldiers; among themselves they give way loosely |
| Interrupting an attack | Only hard hits (rocket, head, striking limb); light hits make it flinch |

A swarm of tough enemies is the most expensive case: severing and hit tests run on many at once.

### Spawning (game)
Enemies come up from the depth: nobody sees them appear, only crawl out.
- Deep in a cave no soldier can see into, player or comrade.
- Far enough away, close enough to arrive soon, and only where a way to the soldiers exists.
- Without a cave nearby they dig out of the sand behind a rock or a crest. Digging out in plain view is a rare,
  deliberate shock.

### Way finding (game)
- A net of points on floors, walls and ceilings, built piece by piece with the terrain.
- One calculation from the soldiers gives every point its direction; each enemy follows it.
- The net changes only when the terrain does (crater, removed boulder): first the terrain is rebuilt, then that area of
  the net, beside the frame (worker). Blasts close together are handled once. It can open a new way or bury one.
- The directions also depend on where the soldiers are: recalculated when one has moved a good way, not every frame.
- An enemy standing where a crater opens needs no net: its legs find no ground and it falls.
- Enemies are not all-knowing: they go where they last saw or heard a soldier.
- Warriors walk and climb, the harvestman comes over ceilings and steep walls, the tanker needs wide, flat ways.

Risk, to check before way finding: how often the terrain has no suitable cave nearby, or none leading up. Swarmfront
may have to make its own nests or shafts.

### Without attacking
Rest (also on walls and ceilings), groom, move palps and antennae, look around, roam, search, pause, threaten, flee.

### Group behavior
- One decision for a group, each member only keeps distance and direction.
- One shared way to the target instead of one search per enemy; harder with walls and caves.
- Enemies decide in turns, far ones less often.
- This saves on deciding only. Legs, ground rays and physics need their own cheaper mode for far ones.

### Fleeing
- Who flees: see the roles above.
- Triggers: badly hurt, after losing limbs, many losses around or an explosion.
- Away from the danger, out of sight, toward its own group; cornered it attacks. The group gathers again later.

### Cover (later)
- A place the soldier cannot see, checked by sight rays on a few candidates. Craters change cover, so nothing fixed
  in advance. Rocks for the big ones, cave ceilings for the climbers.

### Gaining an advantage
- Surround and get behind; come from above.
- Use a soldier who reloads, is alone or is down.
- Few strike, the others push in or cut off the way. Ambushes later.

### Strategy
| Level | Decides | Example |
|---|---|---|
| Director | when and from where pressure comes | a wave, then calm |
| Group | a common approach | some hold the front, others go around |
| Single enemy | what it does now | attack, duck, flee |

Each enemy scores its options and takes the best one. The player must be able to read the intention.

### Attack
| Part | Rule |
|---|---|
| Body | Depends on its state: on its back it gets up first; limp it does nothing |
| Lost limb | Use the other one, another attack, or flee |
| Where | Ground, walls, ceilings, edges, also against flying soldiers |
| Size | Changes reach, speed and length of the warning |
| Balance | Legs brace, a lunge is caught, heads stay one mesh |
| Warning | Posture and sound before the strike |
| Hit | Flinch, stagger, knock down, die; dead ones stay for a while (open how long) |
| Senses (game) | Sight with cover and darkness, hearing shots and jetpacks, vibrations; losing and searching |

#### Course of an attack
The steps follow from what is sensed, not from a clock.

| Step | Goes on when |
|---|---|
| Turn and close in | the target is in reach and in front |
| Wind up | the body is set and the limb drawn back; the target is tracked |
| Strike | the aim point is fixed at the start of the strike, so the target can dodge |
| Recover | the enemy stands again; it may be off balance after a miss |

- It can break off in every step: target gone or out of reach, enemy hit, footing lost.
- Out of reach or dodged, it snaps at nothing.
- The striking part moves toward a point at a limited speed (IK), as in [GETTING_UP.md](GETTING_UP.md).
- The kit reports each step, and the path of the striking tip each tick so fast strikes do not skip the target.

## Other creatures
Insects and animals outside Swarmfront's enemies follow the same system. Attacking is optional for them: pincers
(crab, scorpion), stinger (scorpion), mouthparts (spiders, centipedes, ants), catching arms (mantis), jaws and paws
(tiger), diving (flying insects).

## Coop with a host
- Physics does not run the same on every machine, so sending only kind, target and start time is not enough for
  lunges, ragdolls and getting up: the host has to send body positions as well. What exactly is open.
- The host alone decides hits.

## Feel
- A warning the player can read: posture and sound before the strike.
- Time to react, and difficulty as settings of the game.

## Sound and effects
- The kit only reports events. Sounds come from `beat-studio-v5`, voices from `speech-synthesis`.

## Testing
- Demo: a target placed by the mouse, a key to attack (to be chosen), slow motion, a moving target, several creatures.
- Vitest, headless: the tip reaches the target; out of reach and dodged miss; feet stay planted; steps in order; breaking
  off; walls and ceilings; every preset that can attack.

## Order
1. Measure how many enemies run at once.
2. SciFi warrior into Swarmfront without attacks: shows how kit and game fit, and what enemies cost.
3. Interface of the kit; terms into [vocabulary.md](vocabulary.md).
4. Motions without attacking.
5. The SciFi warrior's blade strike (needs no jump), then its bite, then the tanker and the harvestman.
6. Senses, AI, hits and damage in the game.

Depends on work in progress: getting up by own strength ([GETTING_UP.md](GETTING_UP.md)) and one movement system
([UNIFICATION.md](UNIFICATION.md)).

## Open
- Warning time before a strike: a setting of the game, per attack.
- How the game gets the kit. Proposal: synced copy, never edited in the game.
- How large the swarm can be: measure first.

## Requirements to change
[REQUIREMENTS.md](REQUIREMENTS.md) still excludes autonomous AI, sound and creatures pushing dynamic bodies. AI and
sound stay outside the kit; blocking soldiers is now wanted.
