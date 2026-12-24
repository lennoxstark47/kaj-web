import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';

type Position = { x: number; y: number };

/**
 * When the board comes back from the server changed by someone else, each card that has a new place
 * slides there once. Returns a function to call before this person's own move, which needs no slide.
 */
export function useSlide(root: RefObject<HTMLElement | null>, arrival: number) {
  const before = useRef(new Map<string, Position>());
  const seen = useRef(arrival);
  const own = useRef(false);
  useLayoutEffect(() => {
    if (!root.current) return;
    const now = new Map<string, Position>();
    const elements = new Map<string, HTMLElement>();
    for (const element of root.current.querySelectorAll<HTMLElement>('[data-card]')) {
      const list = element.closest<HTMLElement>('[data-scroll]')!;
      const box = element.getBoundingClientRect();
      // Counted without scrolling, which moves cards but isn't a change.
      now.set(element.dataset.card!, { x: box.left, y: box.top + list.scrollTop });
      elements.set(element.dataset.card!, element);
    }
    const arrived = arrival !== seen.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (arrived && !own.current && !still) {
      for (const [key, element] of elements) {
        const from = before.current.get(key);
        const to = now.get(key)!;
        if (!from || (Math.abs(from.x - to.x) < 1 && Math.abs(from.y - to.y) < 1)) continue;
        element.animate(
          [
            { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` },
            { transform: 'none' },
          ],
          { duration: 200, easing: 'ease-out' },
        );
      }
    }
    if (arrived) own.current = false;
    seen.current = arrival;
    before.current = now;
  });
  return useCallback(() => {
    own.current = true;
  }, []);
}
