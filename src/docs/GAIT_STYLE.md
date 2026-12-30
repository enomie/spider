# Gait style: sway and swagger for the upright walker

Status: **proposal**, not built. Why the humanoid walks woodenly, what research says, and how one walk can read as a man,
a woman, someone motivated or someone drunk.

## What the walk does today

From `core/skeleton/upright-walk.ts`, `upright-pose.ts` and `shared/skeleton/humanoid-motion.ts`:

| Movement | Today |
|---|---|
| Turning about the vertical axis | Pelvis and shoulders do turn against each other, but so little that it hardly reads; the shoulders barely move against the walking direction |
| Rolling about the forward axis | **None while walking.** Only the idle pose drops a hip |
| Weight to the side | Small pelvis shift over the standing foot, trailing behind the step |
| Up and down | Only a by-product of the legs' reach while walking; a designed wave exists only for running |
| Trunk roll, head compensation | None |
| Arms | Forward and back with an elbow bend; no distance from the body, no lag |
| Shape in time | Driven by the foot distance (`lead`), then eased: a blunted zigzag, not a wave, and late |
| Style | One walk; `bodyMotion` only scales it |

So the impression is right: rotation about the vertical axis is tiny, about the forward axis it is missing.

## What research says

- **A walk is a few sine waves.** Troje describes each walker as a mean posture plus sine and cosine at the stride
  frequency and at twice that; this covers nearly all of the motion. Walkers become points in one space, and directions in
  it mean "more male", "heavier", "happier", "more nervous". Unuma et al. had shown before that gaits mix well in the
  frequency domain.
- **Man and woman (Troje).** The exaggerated man has wider shoulders than hips, much sideways body sway and elbows held
  away from the body; the woman the reverse, elbows close; the hip motion of the two is in opposite phase. Overall the man
  takes more room.
- **Man and woman (Bruening et al., measured).** Women roll the pelvis clearly more and turn pelvis and trunk more; the
  trunk does not roll more. Step length differences vanish once body size is accounted for. Perceived differences in
  animation are therefore partly body shape and partly exaggeration.
- **Speed matters.** Slow walking turns pelvis and chest together; faster walking turns them against each other. Pelvic
  rotation grows with speed and lengthens the step.
- **Timing of the roll.** The hip of the swinging leg drops early in the stance of the other one.
- **Mood.** Joy and anger: faster, larger movement, more arm swing. Sadness: slower, little arm swing, neck and chest bent
  forward. Trunk and neck posture carry mood beyond what speed explains.
- **Alcohol.** Slower cadence, wider steps, feet turned out, more variation from step to step. Feet placement is the main
  way walkers keep their balance.
- **Balance rule (Hof).** A foot is placed by where the center of mass is *and how fast it moves* (extrapolated center of
  mass). This gives stumbling and catching steps without scripting them.

## Proposed model

### One clock

A **stride phase** (one left and one right step) from the gait cycle, held to the real touch-downs, so the waves stay with
the feet when a step comes early.

### Channels

Each moving degree of freedom is one **channel**: an offset (posture) plus one or two sine waves of the stride phase, each
with amplitude and phase shift.

| Channel | Waves per stride |
|---|---|
| Pelvis: turn, roll, shift to the side | one |
| Chest: turn, roll (own phase against the pelvis) | one |
| Head: counter turn and roll, so the gaze stays calm | one |
| Arms: swing, distance from the body, elbow (lagging the shoulder) | one |
| Height of the pelvis, trunk lean | two |

The first stage of "natural" is only this table: a neutral walk with all channels.

### Style

A **gait style** is data only:

- the channel numbers (amplitude, phase, offset),
- the step settings: cadence, step length, step width, foot turn-out, step height, swing share,
- the irregularity: how much these vary from step to step (seeded, so it repeats in tests).

Styles are stored as **differences to the neutral walk** and can be added with weights: male plus motivated, female plus a
little drunk. A weight above one caricatures. Speed changes amplitudes and the pelvis-chest phase inside the neutral walk,
so styles do not have to repeat it.

Starting directions, to be tuned by eye:

| Style | Mainly |
|---|---|
| Man | shoulders roll and turn, weight shifts sideways, elbows out, steps wider, toes slightly out |
| Woman | pelvis rolls and turns more, shoulders calmer, elbows close, steps narrow |
| Motivated | quicker and longer steps, upright or slightly forward, strong arm swing, more spring |
| Downcast | slow, short steps, chest and neck bent, arms nearly still |
| Drunk | slow, wide, irregular, plus balance below |

### Drunk is more than waves

Noise on the joints looks like shaking, not like being drunk. The cause must be balance: the upper body is a pendulum that
drifts and is pulled back late; the next foot goes where the balance rule asks, including wide or crossed steps. Too far
out, it falls through the existing ragdoll and gets up through [GETTING_UP.md](GETTING_UP.md). This is its own stage.

### No fake animation

Nothing blends between poses. Channels move pelvis and trunk, and the legs are solved from where the hips then are to the
planted feet. Mixing styles mixes their **numbers**, not poses.

## Changes this needs in the code

- The leg reach that sets the pelvis height must use the hip joints **after** roll and turn, or a rolled pelvis overstretches
  a leg.
- `lead` as driver of trunk and arms is replaced by the stride phase, not run beside it.
- `hips.sway`, `hips.twist` and `arms.counter` move into the neutral style.
- Footwork gets step width and foot turn-out as settings.
- Jumping, climbing and mantling fade the channels out as they do the body motion today.

## Stages

| Stage | Result | Done when |
|---|---|---|
| 1 | Stride phase and neutral channels, walking | pelvis and shoulders visibly turn and roll, planted feet do not slide |
| 2 | Styles as data, mixed by sliders in the demo | man, woman, motivated, downcast are told apart from front and side |
| 3 | Speed dependence; running as channels too | no second set of swing rules left |
| 4 | Drunk: balance and step placement | it staggers, catches itself, sometimes falls |

## Decided

- A style changes the walk only. Body shape is changed separately.
- Styles are clearly readable, with a strength setting that turns them down toward realistic.
- First the neutral walk until it looks right, then man with swagger and motivated.

## Open points

- Other animals could use the same channels on their spine and head. Not part of this plan.
- Names to add to [vocabulary.md](vocabulary.md) when built: stride phase, channel, gait style. `sway` is already taken for
  appendages, so the pelvis movement should be called weight shift.

## Sources

Troje's chapter was read in full, Bruening et al. in part. The others were seen only as search summaries: check them before
relying on a detail. No numbers are copied here; they go into the style data.

- Troje 2002, [The little difference](https://www.biomotionlab.ca/Text/WDP2002_Troje.pdf); *Decomposing biological motion*,
  Journal of Vision 2
- Unuma, Anjyo, Takeuchi 1995,
  [Fourier principles for emotion-based human figure animation](https://www.semanticscholar.org/paper/Fourier-principles-for-emotion-based-human-figure-Unuma-Anjyo/ca2fc0d6273befc31ebb8c86e68490132ab58c85)
- Bruening et al. 2020, [Whole body kinematic sex differences](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0237449)
- [Kinematic aspects of trunk motion and gender effect](https://pmc.ncbi.nlm.nih.gov/articles/PMC2843703/)
- [Walking speed and upper body kinematics](https://www.sciencedirect.com/science/article/abs/pii/S096663621730098X)
- [Expression of emotion in gait (Effort-Shape)](https://www.sciencedirect.com/science/article/abs/pii/S0167945711000741)
- [Alcohol and gait, gender differences](https://pmc.ncbi.nlm.nih.gov/articles/PMC9637089/)
- [Margin of stability and extrapolated center of mass](https://pmc.ncbi.nlm.nih.gov/articles/PMC3387299)
