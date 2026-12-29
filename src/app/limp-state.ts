/** Going limp, lying, getting up and being in control again: the same for every actor on the stage. */

export interface LimpBody {
  /** moves the ragdoll and works its muscles toward getting up */
  update(dt: number): void;
  shift(x: number, z: number): void;
  dispose(): void;
  /** can be carried by its limbs from where it is, to be handed over to the movement */
  readonly isStanding: boolean;
  /** notes how it stands; the function returned then hands over to the movement, after the ragdoll is gone */
  takeStanding(): () => void;
}

export function createLimpState() {
  let ragdoll: LimpBody | undefined;

  const drop = (): void => {
    ragdoll?.dispose();
    ragdoll = undefined;
  };

  const isUp = (): boolean => !ragdoll;

  /** `create` hands over to the ragdoll, or gives none if there is nothing to hand over yet */
  const goLimp = (create: () => LimpBody | undefined): void => {
    if (isUp()) ragdoll = create();
  };

  return {
    get isUp() {
      return isUp();
    },
    get isLimp() {
      return ragdoll !== undefined;
    },
    goLimp,
    /** moves it while limp or getting up; false while it is up */
    update(dt: number): boolean {
      if (!ragdoll) return false;
      ragdoll.update(dt);
      if (ragdoll.isStanding) {
        const handOver = ragdoll.takeStanding();
        // dropped first, so its bodies are not taken for ground
        drop();
        handOver();
      }
      return true;
    },
    shift(x: number, z: number): void {
      ragdoll?.shift(x, z);
    },
    drop,
  };
}
