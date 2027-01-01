/**
 * Lets the display be dragged elsewhere. It is kept as a shift from where the page placed it, so it works in any layout;
 * a double click puts it back. Remembered in the browser.
 */
const KEY = 'meter-shift';

export interface Shift {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** the shift, corrected so that a box that stands there lies within the window */
export function keepInside(shift: Shift, box: Box, width: number, height: number): Shift {
  // the left and top edge win, should the box be larger than the window
  const along = (start: number, end: number, size: number): number => (start < 0 ? -start : Math.max(-start, Math.min(0, size - end)));
  return { x: shift.x + along(box.left, box.right, width), y: shift.y + along(box.top, box.bottom, height) };
}

export function makeMovable(element: HTMLElement) {
  let shift: Shift = JSON.parse(localStorage.getItem(KEY) ?? '{"x":0,"y":0}') as Shift;
  const place = (next: Shift): void => {
    shift = next;
    element.style.translate = `${shift.x}px ${shift.y}px`;
  };
  const stayInside = (): void => {
    if (element.isConnected) place(keepInside(shift, element.getBoundingClientRect(), window.innerWidth, window.innerHeight));
  };
  place(shift);
  element.style.pointerEvents = 'auto';
  element.style.cursor = 'move';
  element.style.userSelect = 'none';
  element.style.touchAction = 'none';

  let grip: Shift | null = null;
  element.addEventListener('pointerdown', (event) => {
    // not a click into the game behind it
    event.stopPropagation();
    grip = { x: event.clientX - shift.x, y: event.clientY - shift.y };
    element.setPointerCapture(event.pointerId);
  });
  element.addEventListener('pointermove', (event) => {
    if (!grip) return;
    place({ x: event.clientX - grip.x, y: event.clientY - grip.y });
    stayInside();
  });
  element.addEventListener('lostpointercapture', () => {
    grip = null;
    localStorage.setItem(KEY, JSON.stringify(shift));
  });
  element.addEventListener('dblclick', () => {
    place({ x: 0, y: 0 });
    localStorage.removeItem(KEY);
  });

  return { stayInside };
}
