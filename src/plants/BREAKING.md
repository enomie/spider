# Breaking plants

Steps 1 to 4 are built, the rest is planned. In the demo, `src/world/breakable-trees.ts` is the host part. Shots break a plant; what is above the break comes off and falls. Meant for reuse in other games.

## Behaviour
A plant is a tree of plant nodes. A break at a plant segment takes it and everything it carries: branches, leaves,
blossoms and fruits. The rest stays as a stump.

| Hit part | Result |
|---|---|
| twig, thin branch | breaks at once and falls |
| thick branch | takes several hits |
| stem | takes many hits, then the crown topples |
| small plant | is mown down |

Durability follows from the thickness, so it needs no settings per kind (`core/breaking.ts`). The hits are kept on the
plant node, in a copy of the plant.

## Who does what
| Part | Task |
|---|---|
| `core/` | find the plant segment a shot hits, keep the damage, split a plant into stump and broken piece |
| `render/` | draw both parts from the same data |
| host | shooting, falling, effects, colliders |

The system stays free of physics and of imports beyond `three`, see [PLAN.md](PLAN.md).

## Data
- A break is a split of the node list: the node above the break with all its descendants, and the rest. Both are
  valid plants, so drawing and thinning work on them unchanged.
- Leaves and organs record their plant node. Thinning moves them to the wood they grew from.
- The plant data is never changed in place: variants are shared between many plants.
- Thickness stays as grown; a stump does not get thinner.

## In the host
- **Falling:** the broken piece turns about the break, then settles on the ground. No full rigid body at first.
- **Colliders:** built anew for stump and fallen piece with `woodCapsules`.
- **Creatures:** one holding on to a broken piece loses its hold and falls.
- **Forest:** a damaged plant leaves the shared tile field and gets its own.
- **Middle and far distance:** `core/thin.ts` and the impostors show the variant, not the damage. See open questions.

## Steps
Each one ends runnable and tested.

| Step | Content | Visible afterwards |
|---|---|---|
| 1 | Core, tests first: hit, split, leaves and organs know their node | nothing, tests only |
| 2 | Single trees in the demo world: shoot, break, fall, colliders | branches and trunks come down |
| 3 | Durability by thickness, splinters at the break | thick wood needs several hits |
| 4 | Creatures on broken wood | the spider falls with its branch |
| 5 | Forest: damaged plants get their own field | every tree near the creature breaks |

## Open questions
- Should damage stay after a forest tile was dropped and built again, and should far trees show it?
- Do broken pieces stay, or vanish after a while?
- May a falling tree damage other plants or creatures?
- Is shooting enough, or should bites, pincers and heavy creatures break wood too?

## Assumptions (change if wrong)
- Wood does not bend or sway before it breaks.
- A broken piece does not break again.
