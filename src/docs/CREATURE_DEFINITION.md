# Creature definition

A creature is plain data. Types and values will live in `src/shared/`; this file only explains the structure.

```
creature
├─ body: body nodes from head to tail
│   ├─ size, spacing to the previous node
│   └─ largest bend against the previous node; none means rigid
├─ legs: leg pairs, each bound to a body node (mirrored left and right)
│   ├─ mount point on the node
│   ├─ rest point of the foot
│   ├─ gait phase of the left and the right leg
│   └─ segments from hip to foot
│       ├─ length, thickness
│       └─ joint: axis and angle range
├─ gait: swing order, rhythm, step height, adaption to speed
└─ movement: speed, acceleration, turn rate, jump strength, grip
```

- One body node with several leg pairs gives a spider; many nodes with one pair each give a centipede.
- A template ("repeat this node and leg pair") keeps long creatures short to write and to edit in the panel.
- A segment count change in the panel adds or removes joints and keeps the total reach.
- What the panel can change, and its bounds: `src/shared/creature-edit.ts`.

## Default creatures
| Preset | Model | Character |
|---|---|---|
| Wolf spider | Lycosidae | all-round runner |
| Zebra jumping spider | Salticus scenicus | compact, big jumps, aims before jumping |
| House centipede | Scutigera coleoptrata | very long legs, extremely fast |
| Banded centipede | Scolopendra cingulata | long flexible body, short strong legs |
