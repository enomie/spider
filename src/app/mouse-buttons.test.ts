import { describe, expect, it } from 'vitest';
import { createMouseButtons } from './mouse-buttons';

const at = (buttons: number, x = 0) => ({ buttons, clientX: x, clientY: 0 });

describe('the mouse buttons', () => {
  it('sees the left one pressed while the right one is held: the browser reports that as a move', () => {
    const mouse = createMouseButtons();
    mouse.read(at(2));
    mouse.read(at(3));
    expect([mouse.isLeft, mouse.isRight]).toEqual([true, true]);
    expect(mouse.take()).toEqual({ isPressed: true, isClicked: false });
    mouse.read(at(2));
    expect([mouse.isLeft, mouse.isRight]).toEqual([false, true]);
    expect(mouse.take().isClicked).toBe(true);
  });

  it('takes a drag for no click', () => {
    const mouse = createMouseButtons();
    mouse.read(at(1));
    mouse.read(at(0, 40));
    expect(mouse.take()).toEqual({ isPressed: true, isClicked: false });
    expect(mouse.take().isPressed).toBe(false);
  });
});
