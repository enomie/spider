# One movement system for all

What works for which body today, and what it takes to make it one system (M17 to M23 in
[REQUIREMENTS.md](REQUIREMENTS.md)). Checked by imports and [ARCHITECTURE.md](ARCHITECTURE.md), not line by line.

Paths are under `src/core/`. "Four paws" are tiger, chimpanzee and gecko.

| Task | Arthropods | Four paws | Humanoid | To do |
|---|---|---|---|---|
| Body description | leg pairs from data | skeleton | skeleton | done: `LimbBody` (`limb.ts`); used to turn over, walking takes it next |
| IK | `leg-solver` on `ik` | `ik` for living limbs; muscles `reach` on `ik` | like four paws | done; ragdoll and living ranges still differ |
| Planting feet | `creature/stepping` | `skeleton/footwork` | `skeleton/footwork` | partly shared: `takeStep`; see stage 2 |
| Gait | `gait` | `gait` | `gait` | shared already |
| Ground sensing | `surface` | `surface` | `surface` | shared already |
| Looking ahead | `perception` | along the body path | `skeleton/upright-ahead` | one |
| Trunk and steering | `creature/steering` | `skeleton/walk` | `skeleton/upright-walk` | one trunk model, posture as data |
| Jumping | `creature/jumping` | `skeleton/flight` | `skeleton/upright-leap` | one; the path (`jump`) is partly shared |
| Falling, landing | `creature/falling`, `creature/airborne` | `skeleton/flight` | `skeleton/upright-leap` | one; `absorber` is shared already |
| Climbing | like walking | a mode of its own | `skeleton/upright-climb`, `skeleton/upright-mantle` | a wall is ground, grip is an addition |
| Getting up | wolf spider by muscles, others blended (`rise`) | blended | blended | by muscles for all |
| Breathing, looking around | `creature/presentation`, `gaze` | `skeleton/idle` | `skeleton/idle` | one idle behavior |
| Hands, carrying, weapons | – | – | `skeleton/grasp` | stays an addition for humans (M22) |

Wings, flying and severed legs are abilities of single bodies, not a movement system, and stay as they are.

## No penetration (M23)
Today contact is up to each state: `keepOutside` holds the trunk points of creatures in some of them, feet find their
own footholds, a limp body has colliders, and the rest is drawn wherever the pose says. A state that forgets it glitches.

What it takes:
- **One body volume** for every body, built from `LimbBody`: a capsule per segment, alive as limp.
- **One last step for every pose.** States only propose a pose; one resolver moves it from the last valid pose toward
  the proposed one, sweeping the volumes so nothing thin is skipped, and only its result is drawn. No state writes a
  drawn pose itself.
- **What cannot go there is felt:** the body stops, slides or bends at the joints (the IK solves against the contact),
  and the state reads back where it really is instead of where it wanted to be.
- **A way out** for a body already inside (spawn, moving object): pushed out over a few ticks, never jumped.
- **One test for all:** every animal through every state among obstacles; no segment ever deeper than the tolerance.
- **Cost:** many queries per tick. Coarse check first, fine only near something; measured before it is kept.

## Order
Each stage is done when every animal passes the same tests for it.

1. One body description and one IK. Done: every limb is solved by the chain in `ik.ts` within joint ranges. Open: the
   living ranges of skeleton limbs are much wider than the ragdoll ones, partly all the way round, since the living poses
   ask for it; narrowing them means changing those poses. Hands, feet and toes are laid by direction, not solved. The
   living creature body is described only once it goes limp.
2. One footwork for all (M20). Begun: both footworks take their turns to step from `takeStep` (`gait.ts`), and
   `footwork.test.ts` measures the drawn feet. Whole creatures walking on an open floor also wait for their neighbors and
   step instead of dragging; a creature leg looks ahead while the body turns, and lifts off from where it held the foot.
   Open: one module for footholds, swing and climbing; neighbors waiting for the four paws; the new rules for climbing,
   obstacles and limping; the bodies skipped in the test; a creature's `LimbBody` while alive. Arthropods step so often
   that a planted foot hardly shows: they need longer strides or less speed, tried on the wolf spider first.
3. No penetration (M23): body volume, resolver and test, before the states are merged, so each merged one goes through it.
4. One looking ahead, trunk and steering. Decided: the trunk follows the planted feet for every animal, tried on the
   tiger first.
5. One course for jumping, falling and landing.
6. Climbing as walking on steep ground, plus grip.
7. Getting up by muscles for all.
8. Delete the old systems.

Stages 2 to 6 may change how single animals feel to move. Each such change is tried on one animal and judged by the
user before the others get it.

## Tests
- Shared behavior is tested once, on the shared module; per-animal cases only where animals differ.
- How long a run takes is derived from the animal's speed, so a tuned speed does not weaken a check.
- A requirement not yet met stays visible as a skipped test.
