import type { Box } from './arrange';

/** Kept free around the drawing: for the warnings at the top, and the buttons at the bottom. */
const edge = { x: 32, top: 56, bottom: 64 };

/**
 * How to show the whole drawing in a frame. When that would take less zoom than "least", it begins
 * at what comes first and lets the rest run off the side, so that names can still be read.
 */
export function viewFor(
  all: Box[],
  first: Box,
  frame: { width: number; height: number },
  least: number,
): { x: number; y: number; zoom: number } {
  const left = Math.min(...all.map((box) => box.x));
  const top = Math.min(...all.map((box) => box.y));
  const right = Math.max(...all.map((box) => box.x + box.width));
  const bottom = Math.max(...all.map((box) => box.y + box.height));
  const wide = frame.width - edge.x * 2;
  const high = frame.height - edge.top - edge.bottom;
  const zoom = Math.max(least, Math.min(1, wide / (right - left), high / (bottom - top)));

  /** In the middle when it fits. Otherwise as wished, but never with empty room at one end. */
  const along = (from: number, to: number, before: number, room: number, wish: number) => {
    const spare = room - (to - from) * zoom;
    const start = before - from * zoom;
    return spare >= 0 ? start + spare / 2 : Math.min(start, Math.max(start + spare, wish));
  };
  return {
    x: along(left, right, edge.x, wide, edge.x - first.x * zoom),
    y: along(
      top,
      bottom,
      edge.top,
      high,
      edge.top + high / 2 - (first.y + first.height / 2) * zoom,
    ),
    zoom,
  };
}
