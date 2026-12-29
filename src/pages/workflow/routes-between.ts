import { overlaps, type Box, type Point } from './arrange';

export type Route = { path: string; label: Point; end: Point };

/** One Bézier piece: where it starts, its two handles, where it ends. A line has none. */
type Piece = { from: Point; to: Point; handles?: [Point, Point] };
type Curve = { pieces: Piece[]; cost: number; middle?: number };
type Way = { curve: Curve; points: Point[]; label: Point; cost: number };
/** -1 is above, or left when the boxes are stacked. 1 is below, or right. */
type Side = -1 | 1;

const labelRoom = { x: 44, y: 12 };
const crossing = 10_000;
// How high an arc goes, against its natural height. Going round a box comes before squeezing
// between two rows, or a long arc would end up inside a short one.
const rises = [1, 1.2, 1.4, 1.7, 2, 2.4, 0.75, 0.55, 0.4, 3];
/** How far two opposite arrows sit from the middle of a side. */
const apart = { x: 14, y: 28 };

const turn = ({ x, y }: Point): Point => ({ x: y, y: x });
const turnBox = (b: Box): Box => ({ x: b.y, y: b.x, width: b.height, height: b.width });
const turnCurve = (curve: Curve): Curve => ({
  ...curve,
  pieces: curve.pieces.map(({ from, to, handles }) => ({
    from: turn(from),
    to: turn(to),
    ...(handles && { handles: [turn(handles[0]), turn(handles[1])] as [Point, Point] }),
  })),
});
const centre = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const grow = (b: Box, by: number): Box => ({
  x: b.x - by,
  y: b.y - by,
  width: b.width + 2 * by,
  height: b.height + 2 * by,
});
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * An arrow from one box to another that goes round the others.
 *
 * It tries the shapes a person would draw, from plain to roundabout, and takes the first good one:
 * straight across, an arc over or under the row, a bend round a corner. Only when all of them hit a
 * box does it search for a way through.
 */
export function routeBetween(
  from: Box,
  to: Box,
  others: Box[],
  { opposite }: { opposite: boolean },
): Route {
  if (!opposite) return asRoute(best(from, to, others, false));
  // Both arrows of a pair are worked out in the same order, so each knows where the other one is.
  const first = from.x < to.x || (from.x === to.x && from.y <= to.y);
  const there = first ? best(from, to, others, true) : best(to, from, others, true);
  return asRoute(first ? there : best(from, to, others, true, there));
}

function best(from: Box, to: Box, others: Box[], opposite: boolean, avoid?: Way): Way {
  let found: Way | undefined;
  for (const make of shapes(from, to, opposite)) {
    const curve = make();
    // Weighing only adds to the cost.
    if (!curve || (found && curve.cost >= found.cost)) continue;
    const way = weigh(curve, from, to, others, avoid);
    if (!found || way.cost < found.cost) found = way;
    // The first shape is the plain one. When it is free, nothing else can look better.
    if (found.cost < 1) return found;
  }
  if (!found || found.cost >= crossing) {
    // The second of a pair keeps more distance, so it runs beside the first and not on top of it.
    for (const margin of avoid ? [28, 20, 6, 1] : [16, 10, 4, 1]) {
      const curve = search(from, to, others, margin);
      const way = curve && weigh(curve, from, to, others, avoid);
      if (way && (!found || way.cost < found.cost)) found = way;
      if (found && found.cost < crossing) break;
    }
  }
  return found!;
}

// ---- Shapes ----

type Make = () => Curve | undefined;

/** Every shape worth trying, best first. Stacked boxes use the same ones, turned on their side. */
function shapes(from: Box, to: Box, opposite: boolean): Make[] {
  const flat = { from, to, turned: false };
  const stacked = { from: turnBox(from), to: turnBox(to), turned: true };
  const gapX = gapBetween(from, to);
  const gapY = gapBetween(stacked.from, stacked.to);
  // Side by side wins, unless the other box is much further up or down than across.
  const across = gapX >= 40 ? gapY <= 4 * gapX : gapX >= gapY;
  const [one, two] = across ? [flat, stacked] : [stacked, flat];

  const drawn = ({ turned }: typeof flat, make: Make): Make =>
    turned
      ? () => {
          const curve = make();
          return curve && turnCurve(curve);
        }
      : make;
  const all: Make[] = [];
  for (const way of [one, two]) {
    const later = way === one ? 0 : 160;
    const gap = way.turned ? gapY : gapX;
    const dir = centre(way.to).x >= centre(way.from).x ? 1 : -1;
    // Round the diagram clockwise: right goes over, left goes under, down on the right, up on the left.
    const side = (way.turned ? dir : -dir) as Side;
    const shift = opposite ? side * (way.turned ? apart.y : apart.x) : 0;
    if (gap >= 16)
      all.push(
        drawn(way, () => plain(way.from, way.to, dir, shift, way.turned && opposite, later)),
      );
    if (gap >= 100)
      for (const early of [true, false])
        all.push(drawn(way, () => sideStep(way.from, way.to, dir, shift, early, later + 60)));
    const natural = 22 + 0.09 * Math.abs(centre(way.to).x - centre(way.from).x);
    for (const other of [side, -side as Side])
      for (const [i, scale] of rises.entries()) {
        const rise = Math.max(30, natural * scale);
        const cost = later + 100 + i * 12 + (other === side ? 0 : opposite ? 400 : 60);
        all.push(drawn(way, () => arc(way.from, way.to, dir, other, rise, cost)));
      }
    all.push(drawn(way, () => corner(way.from, way.to, dir, later + 180)));
  }
  return all;
}

const gapBetween = (a: Box, b: Box) => Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));

/** Where an arrow leaves and arrives when it goes straight across. */
function across(from: Box, to: Box, dir: number, shift: number) {
  const most = Math.min(from.height, to.height) * 0.3;
  const by = Math.sign(shift) * Math.min(Math.abs(shift), most);
  const top = Math.max(from.y, to.y);
  const bottom = Math.min(from.y + from.height, to.y + to.height);
  // Boxes that are only a little out of line get a level arrow instead of a small wiggle.
  const level = bottom - top >= 24 + 2 * Math.abs(by) ? (top + bottom) / 2 : undefined;
  return {
    start: { x: dir > 0 ? from.x + from.width : from.x, y: (level ?? centre(from).y) + by },
    end: { x: dir > 0 ? to.x : to.x + to.width, y: (level ?? centre(to).y) + by },
    by,
  };
}

function plain(
  from: Box,
  to: Box,
  dir: number,
  shift: number,
  early: boolean,
  cost: number,
): Curve {
  const { start, end, by } = across(from, to, dir, shift);
  // In a stacked pair the names would touch side by side, so each sits nearer its own start.
  const middle = early ? 0.35 : 0.5;
  if (Math.abs(start.y - end.y) < 0.5) return { pieces: [{ from: start, to: end }], cost, middle };
  const width = Math.abs(end.x - start.x);
  const height = end.y - start.y;
  // Moving the steep part sideways as well keeps the two arrows of a pair evenly apart all the way.
  const slide = -Math.sign(by) * Math.sign(height) * Math.min(Math.abs(by), width / 4);
  const reach = dir * Math.max(width / 2, Math.min(40, Math.abs(height) / 4));
  const handles: [Point, Point] = [
    { x: start.x + reach + slide, y: start.y },
    { x: end.x - reach + slide, y: end.y },
  ];
  return { pieces: [{ from: start, to: end, handles }], cost, middle };
}

/** Changes rows right after leaving or just before arriving, and is level for the rest. */
function sideStep(
  from: Box,
  to: Box,
  dir: number,
  shift: number,
  early: boolean,
  cost: number,
): Curve | undefined {
  const { start, end } = across(from, to, dir, shift);
  const step = 112 * dir;
  if (Math.abs(end.x - start.x) < 160 || Math.abs(end.y - start.y) < 1) return undefined;
  const bend = (a: Point, b: Point): Piece => ({
    from: a,
    to: b,
    handles: [
      { x: (a.x + b.x) / 2, y: a.y },
      { x: (a.x + b.x) / 2, y: b.y },
    ],
  });
  const turnAt = early ? { x: start.x + step, y: end.y } : { x: end.x - step, y: start.y };
  return {
    pieces: early
      ? [bend(start, turnAt), { from: turnAt, to: end }]
      : [{ from: start, to: turnAt }, bend(turnAt, end)],
    cost,
    // The name goes on the level part.
    middle: early ? 0.65 : 0.35,
  };
}

/** Over or under everything between the two. Longer arcs rise higher, so several nest. */
function arc(from: Box, to: Box, dir: number, side: Side, rise: number, cost: number): Curve {
  // Leaving past the middle and arriving before it keeps the arrows in and out of one box apart.
  const inset = (b: Box) => dir * Math.min(20, b.width / 8);
  const edge = (b: Box) => (side < 0 ? b.y : b.y + b.height);
  const start = { x: centre(from).x + inset(from), y: edge(from) };
  const end = { x: centre(to).x - inset(to), y: edge(to) };
  const furthest = side < 0 ? Math.min(start.y, end.y) : Math.max(start.y, end.y);
  // A curve reaches three quarters of the way to its handles.
  const y = (furthest + side * rise - (start.y + end.y) / 8) / 0.75;
  const lean = (end.x - start.x) * 0.1;
  return {
    pieces: [
      {
        from: start,
        to: end,
        handles: [
          { x: start.x + lean, y },
          { x: end.x - lean, y },
        ],
      },
    ],
    cost,
  };
}

/** Out of the side and into the top or bottom, for boxes that are diagonal to each other. */
function corner(from: Box, to: Box, dir: number, cost: number): Curve | undefined {
  const down = centre(to).y > centre(from).y;
  const start = { x: dir > 0 ? from.x + from.width : from.x, y: centre(from).y };
  const end = { x: centre(to).x, y: down ? to.y : to.y + to.height };
  if ((end.x - start.x) * dir < 24 || (end.y - start.y) * (down ? 1 : -1) < 24) return undefined;
  const handles: [Point, Point] = [
    { x: start.x + (end.x - start.x) * 0.7, y: start.y },
    { x: end.x, y: end.y - (end.y - start.y) * 0.7 },
  ];
  return { pieces: [{ from: start, to: end, handles }], cost };
}

// ---- Choosing ----

function weigh(curve: Curve, from: Box, to: Box, others: Box[], avoid?: Way): Way {
  const points = follow(curve.pieces);
  let cost = curve.cost;
  for (const box of others) {
    if (hits(points, grow(box, 2))) cost += crossing;
    else if (hits(points, grow(box, 10))) cost += 120;
  }
  // The ends touch their own boxes, so there only going in counts, or coming close further on.
  const [start, end] = [points[0]!, points.at(-1)!];
  const between = points.filter((p) => distance(p, start) > 28 && distance(p, end) > 28);
  for (const box of [from, to]) {
    if (hits(points, grow(box, -0.05))) cost += crossing;
    else if (hits(between, grow(box, 6))) cost += 120;
  }

  let label = alongside(points, curve.middle ?? 0.5);
  let worst = Infinity;
  for (const step of [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32]) {
    const spot = alongside(points, (curve.middle ?? 0.5) + step);
    let trouble = Math.abs(step) * 10;
    if (avoid && distance(spot, avoid.label) < 26) trouble += 1000;
    const room = {
      x: spot.x - labelRoom.x,
      y: spot.y - labelRoom.y,
      width: 2 * labelRoom.x,
      height: 2 * labelRoom.y,
    };
    for (const box of others) if (overlaps(room, box)) trouble += 40;
    if (trouble < worst) [worst, label] = [trouble, spot];
    if (trouble === 0) break;
  }
  if (worst >= 40) cost += worst >= 1000 ? 2000 : 30;
  if (avoid) {
    const close = points.filter((p) => avoid.points.some((q) => distance(p, q) < 8)).length;
    cost += (close / points.length) * 1500;
  }
  return { curve, points, label, cost };
}

/** Points close enough together to stand for the curve. */
function follow(pieces: Piece[]): Point[] {
  const points = [pieces[0]!.from];
  for (const { from, to, handles } of pieces) {
    const steps = handles ? 32 : 8;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const at = (axis: 'x' | 'y') =>
        handles
          ? u ** 3 * from[axis] +
            3 * u * u * t * handles[0][axis] +
            3 * u * t * t * handles[1][axis] +
            t ** 3 * to[axis]
          : u * from[axis] + t * to[axis];
      points.push({ x: at('x'), y: at('y') });
    }
  }
  return points;
}

/** The point a part of the way along, measured by length. */
function alongside(points: Point[], part: number): Point {
  const lengths = points.slice(1).map((point, i) => distance(points[i]!, point));
  let left = lengths.reduce((sum, n) => sum + n, 0) * part;
  for (const [i, length] of lengths.entries()) {
    if (length > 0 && left <= length) {
      const [a, b] = [points[i]!, points[i + 1]!];
      return { x: a.x + ((b.x - a.x) * left) / length, y: a.y + ((b.y - a.y) * left) / length };
    }
    left -= length;
  }
  return points.at(-1)!;
}

/** Whether a line through the points enters the box. */
function hits(points: Point[], box: Box): boolean {
  const [left, right] = [box.x, box.x + box.width];
  const [top, bottom] = [box.y, box.y + box.height];
  return points.some((b, i) => {
    const a = points[i - 1] ?? b;
    // Most lines are nowhere near, and this runs often while someone drags a status.
    if (a.x <= left && b.x <= left) return false;
    if (a.x >= right && b.x >= right) return false;
    if (a.y <= top && b.y <= top) return false;
    if (a.y >= bottom && b.y >= bottom) return false;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    // The part of the line that is between the sides, and the part between top and bottom.
    const x = dx === 0 ? [0, 1] : [(left - a.x) / dx, (right - a.x) / dx];
    const y = dy === 0 ? [0, 1] : [(top - a.y) / dy, (bottom - a.y) / dy];
    const enter = Math.max(0, Math.min(x[0]!, x[1]!), Math.min(y[0]!, y[1]!));
    const leave = Math.min(1, Math.max(x[0]!, x[1]!), Math.max(y[0]!, y[1]!));
    return enter < leave;
  });
}

// ---- Searching ----

const ways = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/**
 * The shortest way with the fewest bends, along lines that pass each box at the margin. Only a
 * crowded drawing needs it, for example one where someone put a box in every simple way.
 */
function search(from: Box, to: Box, others: Box[], margin: number): Curve | undefined {
  const boxes = [from, to, ...others];
  const line = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
  const xs = line(
    boxes.flatMap((b, i) => [
      b.x - margin,
      b.x + b.width + margin,
      ...(i < 2 ? [centre(b).x] : []),
    ]),
  );
  const ys = line(
    boxes.flatMap((b, i) => [
      b.y - margin,
      b.y + b.height + margin,
      ...(i < 2 ? [centre(b).y] : []),
    ]),
  );
  const walls = boxes.map((b) => grow(b, margin - 0.5));
  // Just outside the middle of each side.
  const doors = (b: Box) => {
    const { x, y } = centre(b);
    return [
      { edge: { x: b.x + b.width, y }, out: { x: b.x + b.width + margin, y } },
      { edge: { x, y: b.y + b.height }, out: { x, y: b.y + b.height + margin } },
      { edge: { x: b.x, y }, out: { x: b.x - margin, y } },
      { edge: { x, y: b.y }, out: { x, y: b.y - margin } },
    ];
  };
  const open = (a: Point, b: Point) => !walls.some((wall) => hits([a, b], wall));

  type Step = { x: number; y: number; way: number; cost: number; before?: Step };
  const key = (x: number, y: number, way: number) => (x * ys.length + y) * 4 + way;
  const cheapest = new Map<number, number>();
  const queue: Step[] = [];
  const add = (step: Step) => {
    const name = key(step.x, step.y, step.way);
    if ((cheapest.get(name) ?? Infinity) <= step.cost) return;
    cheapest.set(name, step.cost);
    let low = 0;
    for (let high = queue.length; low < high;) {
      const half = (low + high) >> 1;
      if (queue[half]!.cost > step.cost) low = half + 1;
      else high = half;
    }
    queue.splice(low, 0, step);
  };
  // A way out can be shut by a neighbour that is too close.
  const usable = (b: Box, next: Box[]) =>
    doors(b).map((door) => ({
      ...door,
      free: !next.some((n) => hits([door.edge, door.out], grow(n, margin - 0.5))),
    }));
  usable(from, [to, ...others]).forEach(({ out, free }, way) => {
    if (free) add({ x: xs.indexOf(out.x), y: ys.indexOf(out.y), way, cost: 0 });
  });
  const goals = usable(to, [from, ...others]);
  while (queue.length > 0) {
    const step = queue.pop()!;
    if (step.cost > cheapest.get(key(step.x, step.y, step.way))!) continue;
    const here = { x: xs[step.x]!, y: ys[step.y]! };
    // Arriving goes against the way out, so the last piece runs straight into the side.
    const goal = goals[(step.way + 2) % 4]!;
    if (goal.free && goal.out.x === here.x && goal.out.y === here.y) {
      const corners: Point[] = [goal.edge];
      let first: Step = step;
      for (let at: Step | undefined = step; at; at = at.before) {
        corners.unshift({ x: xs[at.x]!, y: ys[at.y]! });
        first = at;
      }
      corners.unshift(doors(from)[first.way]!.edge);
      return { pieces: rounded(corners), cost: 600 + step.cost / 10 };
    }
    ways.forEach((way, i) => {
      if (i === (step.way + 2) % 4) return;
      const [x, y] = [step.x + way.x, step.y + way.y];
      if (xs[x] === undefined || ys[y] === undefined) return;
      const there = { x: xs[x], y: ys[y] };
      if (!open(here, there)) return;
      const cost = step.cost + distance(here, there) + (i === step.way ? 0 : 80);
      add({ x, y, way: i, cost, before: step });
    });
  }
  return undefined;
}

/** Straight pieces with soft corners. */
function rounded(all: Point[]): Piece[] {
  // Points in the middle of a straight piece would make corners where there are none.
  const corners = all.filter((p, i) => {
    const [a, b] = [all[i - 1], all[i + 1]];
    return !a || !b || !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });
  const pieces: Piece[] = [];
  let at = corners[0]!;
  corners.slice(1).forEach((p, i) => {
    const next = corners[i + 2];
    if (!next) {
      pieces.push({ from: at, to: p });
      return;
    }
    const size = Math.min(20, distance(corners[i]!, p) / 2, distance(p, next) / 2);
    const towards = (q: Point, by: number) => ({
      x: p.x + Math.sign(q.x - p.x) * by,
      y: p.y + Math.sign(q.y - p.y) * by,
    });
    const [before, after] = [towards(corners[i]!, size), towards(next, size)];
    pieces.push({ from: at, to: before });
    pieces.push({
      from: before,
      to: after,
      handles: [towards(corners[i]!, size * 0.45), towards(next, size * 0.45)],
    });
    at = after;
  });
  return pieces.filter(({ from, to }) => distance(from, to) > 0.01);
}

// ---- Writing ----

function asRoute({ curve: { pieces }, label }: Way): Route {
  const n = (value: number) => String(Math.round(value * 100) / 100 + 0);
  const at = ({ x, y }: Point) => `${n(x)} ${n(y)}`;
  const path = pieces.map(({ to, handles }) =>
    handles ? `C ${at(handles[0])} ${at(handles[1])} ${at(to)}` : `L ${at(to)}`,
  );
  return {
    path: [`M ${at(pieces[0]!.from)}`, ...path].join(' '),
    label,
    end: pieces.at(-1)!.to,
  };
}
