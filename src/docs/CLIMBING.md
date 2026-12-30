# Getting up and down obstacles (humanoid)

> The human's own walking code (`upright-*.ts`) is gone; where this names it, read git history. Today's movement:
> [VERTEBRATES.md](VERTEBRATES.md).

Plan, agreed with the user. Which technique applies follows from the height of the edge against the body; the limits
belong with the motion of each animal in `src/shared/skeleton/`.

## Rules
- The grip is at the edge and stays there; the hand turns about the edge while the body passes it.
- First the grip is set, then the body moves. The hips only go where arms and legs can push or pull them.
- No blended poses (see [CLAUDE.md](../../CLAUDE.md)).
- It jumps from a standstill, gathering itself, and straight out of a walk or run.

## The hand, three phases
1. Hang: fingers over the edge, palm on the face, wrist below the edge.
2. Turn over: as the chest reaches the edge, one hand and then the other rolls over it; the fingers stay.
3. Support: heel of the hand on the edge, fingers ahead, the arms push.

## Up, by height of the edge
| Height | Movement | Hands |
|---|---|---|
| low, to mid shin | steps up as it walks | none |
| to the knee | a big step, trunk well forward | none |
| about the hip | hands on the edge, hop, a knee or foot up at the side, stands up | support |
| waist to chest | hop into support on straight arms, a leg up | support |
| to full reach | grips, jumps, feet on the face, pulls up, turns over, pushes, a leg up | all three |
| above reach | run up, one foot kicks off the face, catches the edge, then as above | all three |

On a thin wall it swings the legs over instead of standing up.

## Down
| Way | Movement |
|---|---|
| forward, low | the standing leg bends, the other foot reaches down and sets on |
| forward, hip to chest | squats, a hand on the edge, hops off, lands in the knees |
| backward, higher | turns at the edge, into support, one leg after the other over, lowers to the hang, lets go |

## Test
Station "heights" of the [test course](LOCOMOTION_TEST.md).
