import { describe, expect, it } from 'vitest';
import { viewFor } from './view';

const frame = { width: 1064, height: 520 };
const row = (count: number, x = 0) =>
  Array.from({ length: count }, (_, i) => ({ x: x + i * 300, y: 0, width: 100, height: 50 }));

describe('viewFor', () => {
  it('shows a small drawing at its own size, in the middle of the room that is free', () => {
    expect(viewFor(row(1), row(1)[0]!, frame, 0.6)).toEqual({ x: 482, y: 231, zoom: 1 });
  });

  it('zooms out until everything shows', () => {
    const { x, zoom } = viewFor(row(5), row(5)[0]!, frame, 0.6);
    expect(zoom).toBeCloseTo(1000 / 1300);
    expect(x).toBeCloseTo(32);
  });

  it('never goes below the least zoom, and then begins at what comes first', () => {
    const all = row(20);
    expect(viewFor(all, all[0]!, frame, 0.6)).toMatchObject({ x: 32, zoom: 0.6 });
    // Something to the left of it is a scroll away.
    expect(viewFor(all, all[2]!, frame, 0.6)).toMatchObject({ x: 32 - 600 * 0.6, zoom: 0.6 });
    // At the far end there is no empty room after the last.
    expect(viewFor(all, all[19]!, frame, 0.6).x).toBeCloseTo(1032 - 5800 * 0.6);
    // Fit to screen allows less.
    expect(viewFor(all, all[0]!, frame, 0.15).zoom).toBeCloseTo(1000 / 5800);
  });
});
