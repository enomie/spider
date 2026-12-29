/** Remembers a hit harder than a body can take, until whoever makes it go limp has asked. */
export function createImpact(limit: number) {
  let isHurt = false;
  return {
    /** `speed` of an impact, meters per second */
    hit(speed: number): void {
      if (speed > limit) isHurt = true;
    },
    /** whether there was such a hit since last asked */
    take(): boolean {
      const was = isHurt;
      isHurt = false;
      return was;
    },
  };
}
