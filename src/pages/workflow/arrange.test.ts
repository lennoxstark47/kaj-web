import { describe, expect, test } from 'vitest';
import {
  anyPlace,
  arrange,
  grid,
  nodeSize,
  overlaps,
  pillSize,
  startPlace,
  startSize,
  type Point,
} from './arrange';

type Status = Parameters<typeof arrange>[0][number];
type Move = Parameters<typeof arrange>[1][number];

/** "To do:todo Done:done", with a place after @ if it has one: "Done:done@0,80". */
const statuses = (text: string): Status[] =>
  text.split(' ').map((part) => {
    const [, id, category, x, y] = /^(\w+):(\w+)(?:@(-?\d+),(-?\d+))?$/.exec(part)!;
    return {
      id: id!,
      category: category as Status['category'],
      x: x === undefined ? null : Number(x),
      y: y === undefined ? null : Number(y),
    };
  });
/** "a>b b>c", with * for any status. */
const moves = (text: string): Move[] =>
  text.split(' ').map((part) => {
    const [from, to] = part.split('>');
    return { fromStatusId: from === '*' ? null : from!, toStatusId: to! };
  });
const box = (place: Point) => ({ ...place, ...nodeSize });
const free = (places: Map<string, Point>) => {
  const all = [...places.values()];
  return all.every((a, i) => all.slice(i + 1).every((b) => !overlaps(box(a), box(b))));
};
const fresh = (s: Status[], m: Move[]) => arrange(s, m, { keep: false });

/** The same numbers every time, so a failure can be repeated. */
function random(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}
const sets = Array.from({ length: 200 }, (_, seed) => {
  const next = random(seed + 1);
  const count = 1 + next(20);
  const list: Status[] = Array.from({ length: count }, (_, i) => {
    const placed = next(3) === 0;
    return {
      id: `s${i}`,
      category: (['todo', 'active', 'done'] as const)[next(3)]!,
      x: placed ? next(12) * 200 - 600 : null,
      y: placed ? next(20) * 64 - 300 : null,
    };
  });
  const links: Move[] = Array.from({ length: next(count * 3) }, () => ({
    fromStatusId: next(8) === 0 ? null : `s${next(count)}`,
    toStatusId: `s${next(count)}`,
  }));
  return { seed, list, links };
});

describe('arrange', () => {
  test('puts four in a line in one row, also with moves that skip and go back', () => {
    const places = fresh(
      statuses('todo:todo doing:active review:active done:done'),
      moves('todo>doing doing>review review>done review>doing todo>done done>todo *>done'),
    );
    expect(places).toEqual(
      new Map([
        ['todo', { x: 0, y: 0 }],
        ['doing', { x: 296, y: 0 }],
        ['review', { x: 592, y: 0 }],
        ['done', { x: 888, y: 0 }],
      ]),
    );
  });

  test('spreads branches around the middle row', () => {
    const places = fresh(
      statuses('todo:todo a:active b:active c:active done:done'),
      moves('todo>a todo>b todo>c a>done b>done'),
    );
    const y = (id: string) => places.get(id)!.y;
    expect(new Set(['a', 'b', 'c'].map((id) => places.get(id)!.x)).size).toBe(1);
    expect(y('todo')).toBe(y('a'));
    expect(y('done')).toBe(y('a'));
    expect(y('b') - y('a')).toBe(y('a') - y('c'));
  });

  test('puts what nothing leads to underneath, in the same columns', () => {
    const places = fresh(
      statuses('todo:todo doing:active done:done cancelled:done lost:active'),
      moves('todo>doing doing>done *>cancelled'),
    );
    expect(places.get('cancelled')!.x).toBe(places.get('done')!.x);
    expect(places.get('cancelled')!.y).toBe(places.get('lost')!.y);
    expect(places.get('lost')!.y).toBeGreaterThanOrEqual(nodeSize.height + 72);
  });

  test('keeps the order in an open workflow, and wraps when there are many', () => {
    const list = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ id: `${i}`, category: 'todo', x: null, y: null }));
    const few = [...fresh(list(5) as Status[], []).values()];
    expect(few.map(({ y }) => y)).toEqual([0, 0, 0, 0, 0]);
    expect(few.map(({ x }) => x)).toEqual([0, 296, 592, 888, 1184]);
    const many = fresh(list(20) as Status[], []);
    expect(new Set([...many.values()].map(({ y }) => y)).size).toBe(4);
    expect(free(many)).toBe(true);
  });

  test('leaves room between layers and rows, on the grid', () => {
    for (const { seed, list, links } of sets) {
      const all = [...fresh(list, links).values()];
      expect(all).toHaveLength(list.length);
      for (const [i, a] of all.entries()) {
        expect(Number.isInteger(a.x / grid) && Number.isInteger(a.y / grid), `${seed}`).toBe(true);
        for (const b of all.slice(i + 1))
          expect(overlaps(box(a), box(b), 120, 72), `seed ${seed}`).toBe(false);
      }
    }
  });

  test('gives the same answer every time', () => {
    for (const { list, links } of sets)
      for (const keep of [true, false])
        expect([...arrange(list, links, { keep })]).toEqual([
          ...arrange(structuredClone(list), structuredClone(links), { keep }),
        ]);
  });

  test('never moves a place it keeps, and puts the others where there is room', () => {
    for (const { seed, list, links } of sets) {
      const places = arrange(list, links, { keep: true });
      expect(places.size).toBe(list.length);
      const placed = list.filter(({ x }) => x !== null);
      for (const { id, x, y } of placed) expect(places.get(id)).toEqual({ x, y });
      if (placed.length === 0) continue;
      for (const { id } of list.filter(({ x }) => x === null))
        for (const [other, place] of places)
          if (other !== id)
            expect(overlaps(box(places.get(id)!), box(place), 60), `seed ${seed}`).toBe(false);
    }
  });

  test('puts a new status beside the one that leads to it', () => {
    const places = arrange(
      statuses('todo:todo@0,0 doing:active@300,13 next:active last:done'),
      moves('todo>doing doing>next next>last'),
      { keep: true },
    );
    expect(places.get('next')).toEqual({ x: 600, y: 16 });
    expect(places.get('last')).toEqual({ x: 896, y: 16 });
  });
});

describe('beside the statuses', () => {
  test('starts left of the todo statuses, halfway down them', () => {
    const places = new Map([
      ['a', { x: 0, y: 0 }],
      ['b', { x: 0, y: 136 }],
      ['c', { x: 296, y: 0 }],
    ]);
    const start = startPlace(places, ['a', 'b']);
    expect(start.x + startSize.width).toBeLessThan(0);
    expect(start.y + startSize.height / 2).toBe(92);
    expect(startPlace(new Map(), [])).toEqual({ x: 0, y: 0 });
  });

  test('puts the pill over its status when there is room', () => {
    expect(anyPlace({ x: 0, y: 0 }, [])).toEqual({ x: 76, y: -56 });
  });

  test('never puts the start or a pill on a node', () => {
    for (const { seed, list, links } of sets) {
      const places = arrange(list, links, { keep: true });
      const boxes = [...places.values()].map(box);
      const todo = list.filter(({ category }) => category === 'todo').map(({ id }) => id);
      const start = { ...startPlace(places, todo), ...startSize };
      expect(
        boxes.some((b) => overlaps(start, b)),
        `seed ${seed}`,
      ).toBe(false);
      for (const place of places.values()) {
        const pill = { ...anyPlace(place, boxes), ...pillSize };
        expect(
          boxes.some((b) => overlaps(pill, b)),
          `seed ${seed}`,
        ).toBe(false);
      }
    }
  });
});
