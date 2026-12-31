/**
 * Which mouse buttons are down, read from the buttons every pointer event carries: a second button going down or up is
 * reported as a move, not as a press of its own.
 */

/** pointer travel in pixels up to which a press is a click and not a drag of the view */
export const CLICK_SLOP = 6;

export function createMouseButtons() {
  let buttons = 0;
  const from = { x: 0, y: 0 };
  let isPressed = false;
  let isClicked = false;

  return {
    read({ buttons: next, clientX, clientY }: { buttons: number; clientX: number; clientY: number }): void {
      const was = buttons & 1;
      buttons = next;
      if (!was && next & 1) {
        isPressed = true;
        Object.assign(from, { x: clientX, y: clientY });
      }
      if (was && !(next & 1)) isClicked = Math.hypot(clientX - from.x, clientY - from.y) <= CLICK_SLOP;
    },
    release(): void {
      buttons = 0;
    },
    /** whether the left one was pressed, and clicked, since the last call */
    take() {
      const taken = { isPressed, isClicked };
      isPressed = isClicked = false;
      return taken;
    },
    get isLeft() {
      return (buttons & 1) !== 0;
    },
    get isRight() {
      return (buttons & 2) !== 0;
    },
  };
}
