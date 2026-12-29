import { useCallback, useEffect, useRef } from 'react';

/**
 * Does something once the mouse button or finger is up, or at once if none is down. Leaving a field
 * by pressing a button must not change the page before the press is over, or the button could move
 * away and the click be lost.
 */
export function useAfterPress() {
  const pressing = useRef(false);
  const waiting = useRef<(() => void) | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const down = () => (pressing.current = true);
    const up = () => {
      pressing.current = false;
      // The click itself comes right after this.
      timer = setTimeout(() => {
        const work = waiting.current;
        waiting.current = null;
        work?.();
      });
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);
  return useCallback((work: () => void) => {
    if (pressing.current) waiting.current = work;
    else work();
  }, []);
}
