type Focusable = HTMLElement | SVGElement;

let stopLast = () => {};

/**
 * Puts the focus on something that may not be there yet. The canvas draws a moment after the page
 * around it, so this looks again on each frame, for two seconds at most. Whoever presses something
 * in the meantime has moved on, and is left alone.
 */
export function focusSoon(find: () => Focusable | null | undefined, options?: FocusOptions) {
  stopLast();
  const pressed = new AbortController();
  const until = performance.now() + 2000;
  const look = () => {
    if (pressed.signal.aborted) return;
    const found = find();
    if (!found && performance.now() < until) return requestAnimationFrame(look);
    pressed.abort();
    found?.focus(options);
  };
  stopLast = () => pressed.abort();
  for (const event of ['keydown', 'pointerdown']) {
    window.addEventListener(event, stopLast, { capture: true, signal: pressed.signal });
  }
  requestAnimationFrame(look);
}
