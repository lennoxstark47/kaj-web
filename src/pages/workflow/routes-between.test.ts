import { describe, expect, test } from 'vitest';
import { nodeSize, overlaps, type Box, type Point } from './arrange';
import { routeBetween, type Route } from './routes-between';

const node = (x: number, y: number): Box => ({ x, y, ...nodeSize });
const row = [0, 1, 2, 3, 4].map((i) => node(i * 296, 0));
const others = (all: Box[], ...without: Box[]) => all.filter((b) => !without.includes(b));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Reads the path as a browser does, and returns points a few pixels apart along it. */
function sample({ path }: Route): Point[] {
  expect(path).toMatch(/^M( -?[\d.]+){2}( L( -?[\d.]+){2}| C( -?[\d.]+){6})+$/);
  const points: Point[] = [];
  let at: Point = { x: NaN, y: NaN };
  for (const [, letter, rest] of path.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = rest!.trim().split(' ').map(Number);
    const to = { x: n.at(-2)!, y: n.at(-1)! };
    if (letter === 'M') points.push(to);
    // A line is a curve with its handles on the ends.
    const [a, b] =
      letter === 'C'
        ? [
            { x: n[0]!, y: n[1]! },
            { x: n[2]!, y: n[3]! },
          ]
        : [at, to];
    if (letter !== 'M')
      for (let i = 1; i <= 300; i++) {
        const t = i / 300;
        const u = 1 - t;
        const on = (k: 'x' | 'y') =>
          u ** 3 * at[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t ** 3 * to[k];
        points.push({ x: on('x'), y: on('y') });
      }
    at = to;
  }
  return points;
}

const onEdge = ({ x, y }: Point, b: Box) => {
  const [right, bottom] = [b.x + b.width, b.y + b.height];
  const near = (p: number, q: number) => Math.abs(p - q) < 0.02;
  const inside = x > b.x - 0.02 && x < right + 0.02 && y > b.y - 0.02 && y < bottom + 0.02;
  return inside && (near(x, b.x) || near(x, right) || near(y, b.y) || near(y, bottom));
};
const enters = (points: Point[], b: Box) =>
  points.some(
    ({ x, y }) =>
      x > b.x + 0.1 && x < b.x + b.width - 0.1 && y > b.y + 0.1 && y < b.y + b.height - 0.1,
  );

/** What is true of every arrow. Returns its points. */
function check(route: Route, from: Box, to: Box, name = ''): Point[] {
  const points = sample(route);
  const numbers = [...points, route.label, route.end].flatMap(({ x, y }) => [x, y]);
  expect(numbers.every(Number.isFinite), name).toBe(true);
  expect(onEdge(points[0]!, from), `${name} starts on the edge`).toBe(true);
  expect(onEdge(points.at(-1)!, to), `${name} ends on the edge`).toBe(true);
  expect(distance(points.at(-1)!, route.end), name).toBeLessThan(0.02);
  expect(
    points.some((p) => distance(p, route.label) < 5),
    `${name} has its name on the line`,
  ).toBe(true);
  return points;
}
const go = (from: Box, to: Box, all: Box[] = [], opposite = false) => {
  const route = routeBetween(from, to, others(all, from, to), { opposite });
  const points = check(route, from, to);
  const boxes = all.length ? all : [from, to];
  for (const box of boxes) expect(enters(points, box)).toBe(false);
  return {
    route,
    points,
    top: Math.min(...points.map((p) => p.y)),
    bottom: Math.max(...points.map((p) => p.y)),
  };
};

/** The same numbers every time, so a failure can be repeated. */
function random(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}
/** Boxes anywhere, at least 40 apart, so there is always a clear way. */
const layouts = Array.from({ length: 200 }, (_, seed) => {
  const next = random(seed + 1);
  const boxes: Box[] = [];
  for (let tries = 0; tries < 60 && boxes.length < 3 + (seed % 7); tries++) {
    const box = node(next(1200), next(700));
    if (!boxes.some((b) => overlaps(box, b, 40))) boxes.push(box);
  }
  return { seed, boxes };
});

describe('one arrow', () => {
  test('is straight between neighbours, both ways', () => {
    expect(go(row[0]!, row[1]!, row).route).toEqual({
      path: 'M 168 24 L 296 24',
      label: { x: 232, y: 24 },
      end: { x: 296, y: 24 },
    });
    expect(go(row[1]!, row[0]!, row).route.path).toBe('M 296 24 L 168 24');
    expect(go(node(0, 0), node(0, 136)).route.path).toBe('M 84 48 L 84 136');
  });

  test('stays level between boxes that are a little out of line', () => {
    const { top, bottom } = go(node(0, 0), node(296, 16));
    expect(bottom - top).toBeLessThan(0.01);
  });

  test('curves gently to another row, from side to side', () => {
    const { points } = go(node(0, 0), node(296, 136));
    expect(points[0]).toEqual({ x: 168, y: 24 });
    expect(points.at(-1)).toEqual({ x: 296, y: 160 });
    for (const [i, p] of points.entries()) if (i) expect(p.x).toBeGreaterThan(points[i - 1]!.x);
  });

  test('goes over what it skips and under on the way back, higher when it is further', () => {
    const over = [2, 3, 4].map((i) => go(row[0]!, row[i]!, row));
    const under = [2, 3, 4].map((i) => go(row[i]!, row[0]!, row));
    for (const { bottom } of over) expect(bottom).toBeLessThanOrEqual(0);
    for (const { top } of under) expect(top).toBeGreaterThanOrEqual(48);
    for (const i of [1, 2]) {
      expect(over[i - 1]!.top - over[i]!.top).toBeGreaterThan(24);
      expect(under[i]!.bottom - under[i - 1]!.bottom).toBeGreaterThan(24);
    }
  });

  test('goes round a box between two stacked ones', () => {
    const stack = [0, 1, 2].map((i) => node(0, i * 136));
    go(stack[0]!, stack[2]!, stack);
    go(stack[2]!, stack[0]!, stack);
  });

  test('finds a way out when every simple shape is shut', () => {
    const from = node(400, 400);
    const to = node(1000, 400);
    const wall = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
    // A room with one door, on the side away from the target.
    const walls = [
      wall(600, 300, 20, 260),
      wall(340, 300, 260, 20),
      wall(340, 540, 260, 20),
      wall(340, 320, 20, 60),
      wall(340, 470, 20, 70),
      wall(800, -600, 20, 1100),
    ];
    go(from, to, [from, to, ...walls]);
  });

  test('gives a real path for boxes that touch, overlap or are in the same place', () => {
    const from = node(0, 0);
    for (const to of [
      node(168, 0),
      node(0, 48),
      node(80, 20),
      node(10, 0),
      node(0, 0),
      node(172, 50),
    ])
      for (const opposite of [true, false])
        for (const [a, b] of [
          [from, to],
          [to, from],
        ] as const)
          check(routeBetween(a, b, [], { opposite }), a, b);
  });
});

describe('two opposite arrows', () => {
  const apart = (a: Box, b: Box, all: Box[] = [a, b]) => {
    const rest = others(all, a, b);
    const [there, back] = [
      routeBetween(a, b, rest, { opposite: true }),
      routeBetween(b, a, rest, { opposite: true }),
    ];
    expect(distance(there.label, back.label)).toBeGreaterThanOrEqual(24);
    return [check(there, a, b), check(back, b, a)] as const;
  };

  test('run side by side', () => {
    for (const to of [node(296, 0), node(296, 136), node(296, -136), node(0, 136), node(60, 136)]) {
      const [there, back] = apart(node(0, 0), to);
      for (const p of there)
        expect(Math.min(...back.map((q) => distance(p, q)))).toBeGreaterThan(10);
    }
  });

  test('go over and under when they skip a status', () => {
    const [there, back] = apart(row[0]!, row[2]!, row);
    expect(Math.max(...there.map((p) => p.y))).toBeLessThanOrEqual(0);
    expect(Math.min(...back.map((p) => p.y))).toBeGreaterThanOrEqual(48);
  });
});

test('in 200 layouts no arrow crosses a box, and the names of a pair stay apart', () => {
  const crossed: string[] = [];
  for (const { seed, boxes } of layouts)
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1)) {
        const [, , there, back] = [false, true].flatMap((opposite) =>
          [
            [a, b],
            [b, a],
          ].map(([from, to]) => {
            const route = routeBetween(from!, to!, others(boxes, a, b), { opposite });
            const points = check(route, from!, to!, `seed ${seed}`);
            if (boxes.some((box) => enters(points, box)))
              crossed.push(`${seed}: ${JSON.stringify([from, to, opposite])}`);
            return route;
          }),
        );
        expect(distance(there!.label, back!.label), `seed ${seed}`).toBeGreaterThanOrEqual(24);
      }
  expect(crossed).toEqual([]);
}, 30_000);
