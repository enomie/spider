/** Going limp, lying, getting up and being in control again: the same for every actor on the stage. */

/** how still a ragdoll has to lie before it gets up, meters per second */
const RISE_FROM = 0.6;

export interface Rising {
  update(dt: number): void;
  readonly isDone: boolean;
  /** the floating origin moved by (x, z) */
  shift(x: number, z: number): void;
}

export interface LimpBody {
  update(dt: number): void;
  readonly speed: number;
  /** left out: it always can */
  readonly canGetUp?: boolean;
  shift(x: number, z: number): void;
  dispose(): void;
  /** starts or goes on getting up by its own strength; false once it stands, or if it does not know how */
  getUpByItself?(): boolean;
  /** stands by its own strength, to be handed over to the movement */
  readonly isStanding?: boolean;
  /** notes how it lies; the function returned then builds what gets up, after the ragdoll is gone */
  takeLying(): () => Rising;
}

export function createLimpState() {
  let ragdoll: LimpBody | undefined;
  let rise: Rising | undefined;

  const drop = (): void => {
    rise = undefined;
    ragdoll?.dispose();
    ragdoll = undefined;
  };

  const getUp = (): void => {
    // still on its way down, or not able to
    if (!ragdoll || ragdoll.speed > RISE_FROM || ragdoll.canGetUp === false) return;
    if (ragdoll.getUpByItself?.()) return;
    const build = ragdoll.takeLying();
    // dropped first, so its bodies are not taken for ground
    drop();
    rise = build();
  };

  const isUp = (): boolean => !ragdoll && !rise;

  /** `create` hands over to the ragdoll, or gives none if there is nothing to hand over yet */
  const goLimp = (create: () => LimpBody | undefined): void => {
    if (isUp()) ragdoll = create();
  };

  return {
    get isUp() {
      return isUp();
    },
    /** lying, not yet getting up */
    get isLimp() {
      return ragdoll !== undefined;
    },
    goLimp,
    toggle(create: () => LimpBody | undefined): void {
      if (ragdoll) getUp();
      else goLimp(create);
    },
    /** moves it while limp or getting up; false while it is up */
    update(dt: number): boolean {
      if (ragdoll) {
        ragdoll.update(dt);
        if (ragdoll.isStanding) getUp();
      } else if (rise) {
        rise.update(dt);
        if (rise.isDone) rise = undefined;
      } else {
        return false;
      }
      return true;
    },
    shift(x: number, z: number): void {
      ragdoll?.shift(x, z);
      rise?.shift(x, z);
    },
    drop,
  };
}
