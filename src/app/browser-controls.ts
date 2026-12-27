/**
 * Keeps the browser from acting on keys and gestures while the game is played. In fullscreen the keyboard is locked as
 * far as the browser offers it, which also covers its reserved shortcuts; shortcuts of the operating system can stay.
 */
interface LockableKeyboard {
  lock?: () => Promise<void>;
  unlock?: () => void;
}

export function blockBrowserControls(isPlaying: () => boolean): void {
  const block = (event: Event): void => {
    if (isPlaying() && !(event.target instanceof HTMLInputElement)) event.preventDefault();
  };
  window.addEventListener('keydown', block, { capture: true });
  window.addEventListener('contextmenu', block);
  // zooming the page: Ctrl with the wheel, or a pinch
  window.addEventListener('wheel', (event) => event.ctrlKey && block(event), { capture: true, passive: false });

  const keyboard = (navigator as Navigator & { keyboard?: LockableKeyboard }).keyboard;
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) keyboard?.unlock?.();
    // refused: the shortcuts stay with the browser
    else void keyboard?.lock?.().catch(() => undefined);
  });
  // outside fullscreen Ctrl+W cannot be caught: ask before the page is left. Not in development, where it reloads itself.
  if (import.meta.env.PROD) window.addEventListener('beforeunload', (event) => event.preventDefault());
}
