/** The held jump key: power builds up while it is held and is spent on letting go. */
export function createCharge(seconds: number) {
  let isHeld = false;
  let power = 0;
  const cancel = (): void => {
    isHeld = false;
    power = 0;
  };
  return {
    get isHeld() {
      return isHeld;
    },
    /** 0..1 */
    get power() {
      return power;
    },
    start(): void {
      isHeld = true;
    },
    cancel,
    /** the key is let go but what was built up is not spent yet */
    letGo(): void {
      isHeld = false;
    },
    step(dt: number): void {
      if (isHeld) power = Math.min(1, power + dt / seconds);
    },
    /** the power built up, spent */
    take(): number {
      const share = power;
      cancel();
      return share;
    },
  };
}
