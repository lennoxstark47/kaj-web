import type { StatusCategory } from '../../api/queries';

export type Point = { x: number; y: number };
export type Box = Point & { width: number; height: number };

/** Every status node has this size, so places can be worked out before anything is drawn. */
export const nodeSize = { width: 168, height: 48 };
export const startSize = { width: 40, height: 40 };
export const pillSize = { width: 92, height: 26 };
export const grid = 8;

type Placed = { id: string; category: StatusCategory; x: number | null; y: number | null };
type Link = { fromStatusId: string | null; toStatusId: string };
type Edge = { from: string; to: string };

// From one node to the next. The space between holds the name of a move.
const column = nodeSize.width + 128;
const row = nodeSize.height + 88;
// Arrows that go back pass under the diagram, so the row below it stays further away.
const below = nodeSize.height + 136;
const rank: Record<StatusCategory, number> = { todo: 0, active: 1, done: 2 };

// Adding 0 turns -0 into 0.
const snap = (n: number) => Math.round(n / grid) * grid + 0;
const mean = (all: number[]) => all.reduce((sum, n) => sum + n, 0) / all.length;
const nodeAt = ({ x, y }: Point): Box => ({ x, y, ...nodeSize });

/** Whether two boxes overlap, or come closer than the room asked for. */
export function overlaps(a: Box, b: Box, roomX = 0, roomY = roomX): boolean {
  return (
    a.x < b.x + b.width + roomX &&
    b.x < a.x + a.width + roomX &&
    a.y < b.y + b.height + roomY &&
    b.y < a.y + a.height + roomY
  );
}

/** Places for every status. Keeps places that exist when keep is true, and finds free room for the rest. */
export function arrange(
  statuses: Placed[],
  moves: Link[],
  { keep }: { keep: boolean },
): Map<string, Point> {
  const ids = new Set(statuses.map(({ id }) => id));
  const edges = moves.flatMap(({ fromStatusId: from, toStatusId: to }) =>
    from !== null && from !== to && ids.has(from) && ids.has(to) ? [{ from, to }] : [],
  );
  const kept = new Map<string, Point>();
  if (keep)
    for (const { id, x, y } of statuses) if (x !== null && y !== null) kept.set(id, { x, y });
  if (kept.size > 0) return fillIn(statuses, edges, kept);
  return edges.length > 0 ? inLayers(statuses, edges) : inRows(statuses);
}

function inRows(statuses: Placed[]): Map<string, Point> {
  const rows = statuses.length <= 6 ? 1 : Math.ceil(statuses.length / 5);
  const across = Math.ceil(statuses.length / rows);
  return new Map(
    statuses.map(({ id }, i) => [
      id,
      { x: (i % across) * column, y: Math.floor(i / across) * row },
    ]),
  );
}

/** The moves that go forward. Without the ones that go back there are no circles left. */
function forwardOnly(statuses: Placed[], edges: Edge[]): Edge[] {
  const order = new Map(statuses.map(({ id }, i) => [id, i]));
  const ranks = new Map(statuses.map(({ id, category }) => [id, rank[category]]));
  const onward = edges.filter(({ from, to }) => ranks.get(to)! >= ranks.get(from)!);
  // A circle that is left stays within one category. The order of the statuses says which way is on.
  return onward.filter(
    ({ from, to }) => order.get(to)! > order.get(from)! || !reachable([to], onward).has(from),
  );
}

function reachable(from: string[], edges: Edge[]): Set<string> {
  const found = new Set(from);
  // A set also visits what is added while going through it.
  for (const id of found) for (const edge of edges) if (edge.from === id) found.add(edge.to);
  return found;
}

function inLayers(statuses: Placed[], edges: Edge[]): Map<string, Point> {
  const forward = forwardOnly(statuses, edges);
  const todo = statuses.filter(({ category }) => category === 'todo').map(({ id }) => id);
  // With no todo status, begin at whatever nothing leads to.
  const roots = todo.length
    ? todo
    : statuses
        .filter(({ id }) => forward.some((e) => e.from === id) && !forward.some((e) => e.to === id))
        .map(({ id }) => id);
  if (roots.length === 0) return inRows(statuses);
  const main = reachable(roots, forward);
  const inside = forward.filter(({ from, to }) => main.has(from) && main.has(to));

  const layerOf = new Map([...main].map((id) => [id, 0]));
  // The longest way decides, so an arrow never points back. One round per status is always enough.
  for (let round = 0; round < main.size; round++)
    for (const { from, to } of inside)
      layerOf.set(to, Math.max(layerOf.get(to)!, layerOf.get(from)! + 1));

  const layers: string[][] = [];
  for (const { id } of statuses) if (main.has(id)) (layers[layerOf.get(id)!] ??= []).push(id);

  const rows = placeRows(layers, inside);
  const top = Math.min(...rows.values());
  const places = new Map<string, Point>();
  for (const [id, y] of rows)
    places.set(id, { x: layerOf.get(id)! * column, y: snap((y - top) * row) });

  // What the todo statuses never lead to goes underneath, in the same columns.
  const across = Math.max(layers.length, 4);
  const floor = Math.max(...[...places.values()].map(({ y }) => y)) + below;
  const taken = new Set<number>();
  for (const { id, category } of statuses.filter((status) => !main.has(status.id))) {
    const near = edges.flatMap(({ from, to }) => {
      const layer = from === id ? layerOf.get(to) : to === id ? layerOf.get(from) : undefined;
      return layer === undefined ? [] : [layer];
    });
    const wish = near.length ? Math.round(mean(near)) : category === 'done' ? layers.length - 1 : 0;
    let line = 0;
    let cell: number | undefined;
    for (; cell === undefined; line++)
      cell = [...Array(across).keys()]
        .filter((c) => !taken.has(line * across + c))
        .sort((a, b) => Math.abs(a - wish) - Math.abs(b - wish) || a - b)[0];
    taken.add((line - 1) * across + cell);
    places.set(id, { x: cell * column, y: floor + (line - 1) * row });
  }
  return places;
}

/**
 * A row for each status. The longest way through is the middle row, so the usual course of work is
 * one straight line, and branches go below and above it in turn.
 */
function placeRows(layers: string[][], edges: Edge[]): Map<string, number> {
  const rows = new Map<string, number>();
  let next = layers.at(-1)?.[0];
  for (const layer of [...layers].reverse()) {
    if (next === undefined) break;
    rows.set(next, 0);
    const before = layers[layers.indexOf(layer) - 1];
    // Its layer is one more than that of some status before it, so there always is one.
    next = before?.find((id) => edges.some((e) => e.from === id && e.to === next));
  }
  for (const layer of layers) {
    const taken = new Set(layer.flatMap((id) => rows.get(id) ?? []));
    const branches = layer
      .filter((id) => !rows.has(id))
      .map((id) => {
        const near = edges.flatMap((e) => (e.to === id ? (rows.get(e.from) ?? []) : []));
        return { id, wish: near.length ? mean(near) : 0 };
      })
      // What continues a branch goes first, so it can stay in the row of that branch.
      .sort((a, b) => Math.abs(b.wish) - Math.abs(a.wish));
    for (const { id, wish } of branches) {
      let at = Math.round(wish);
      for (let step = 1; taken.has(at); step++) at += step % 2 ? step : -step;
      taken.add(at);
      rows.set(id, at);
    }
  }
  return rows;
}

/** Leaves the kept places alone and puts the others near what they connect to. */
function fillIn(statuses: Placed[], edges: Edge[], kept: Map<string, Point>): Map<string, Point> {
  const places = new Map(kept);
  const near = (id: string, side: 'from' | 'to') => {
    const other = side === 'from' ? 'to' : 'from';
    return edges.flatMap((e) => {
      const place = e[side] === id ? places.get(e[other]) : undefined;
      return place ? [place] : [];
    });
  };
  let waiting = statuses.filter(({ id }) => !places.has(id));
  const all = [...kept.values()];
  const corner = {
    x: snap(Math.min(...all.map(({ x }) => x))),
    y: snap(Math.max(...all.map(({ y }) => y)) + below),
  };
  while (waiting.length > 0) {
    // First whoever connects to something placed, so a chain of new statuses grows from there.
    const next =
      waiting.find(({ id }) => near(id, 'to').length + near(id, 'from').length > 0) ?? waiting[0]!;
    const before = near(next.id, 'to');
    const after = near(next.id, 'from');
    const beside = before.length ? before : after;
    const wish = beside.length
      ? {
          x: mean(beside.map(({ x }) => x)) + (before.length ? column : -column),
          y: mean(beside.map(({ y }) => y)),
        }
      : corner;
    places.set(next.id, freeRoom(wish, [...places.values()], beside.length === 0));
    waiting = waiting.filter((status) => status !== next);
  }
  return places;
}

/** The free place closest to the wish, with room around it for a pill and for names of moves. */
function freeRoom(wish: Point, taken: Point[], inRow: boolean): Point {
  const free = (place: Point) =>
    !taken.some((other) => overlaps(nodeAt(place), nodeAt(other), 64, 64));
  // Far enough out there is always room: each ring is wider than the last.
  for (let ring = 0; ; ring++) {
    const spots: Point[] = [];
    for (let i = -ring; i <= ring; i++)
      for (let j = -ring; j <= ring; j++)
        if (Math.max(Math.abs(i), Math.abs(j)) === ring && (!inRow || (j === 0 && i >= 0)))
          spots.push({ x: snap(wish.x + (i * column) / 2), y: snap(wish.y + (j * row) / 2) });
    const distance = ({ x, y }: Point) => Math.hypot(x - wish.x, y - wish.y);
    // Below wins from above, as the arrows over the row are there.
    const found = spots
      .filter(free)
      .sort((a, b) => Math.round(distance(a) - distance(b)) || b.y - a.y || b.x - a.x)[0];
    if (found) return found;
  }
}

/** Where the start circle sits: left of the todo statuses and halfway down them, never on a node. */
export function startPlace(places: Map<string, Point>, todoIds: string[]): Point {
  const all = [...places.values()];
  const todo = todoIds.flatMap((id) => places.get(id) ?? []);
  const lead = todo.length ? todo : all;
  if (lead.length === 0) return { x: 0, y: 0 };
  const x = snap(Math.min(...lead.map((p) => p.x)) - 72 - startSize.width);
  const middle = mean(lead.map((p) => p.y)) + (nodeSize.height - startSize.height) / 2;
  const free = (place: Point) =>
    !all.some((p) => overlaps({ ...place, ...startSize }, nodeAt(p), 24));
  for (let step = 0; ; step++)
    for (const place of [
      { x, y: middle + step * grid },
      { x, y: middle - step * grid },
      { x: x - step * grid, y: middle },
    ])
      if (free(place)) return place;
}

/** Where the "Any status" pill sits: over the right end of its status, or the nearest free spot. */
export function anyPlace(target: Point, others: Box[]): Point {
  const { width, height } = pillSize;
  const taken = [...others, nodeAt(target)];
  const free = (place: Point) =>
    !taken.some((box) => overlaps({ ...place, width, height }, box, grid));
  const right = target.x + nodeSize.width;
  const middle = target.y + (nodeSize.height - height) / 2;
  // Arrows over a row arrive left of the middle, so the right end is the quiet one.
  for (let gap = 30; ; gap += grid) {
    const above = target.y - gap - height;
    const under = target.y + nodeSize.height + gap;
    const found = [
      { x: right - width, y: above },
      { x: right - width, y: under },
      { x: target.x, y: above },
      { x: target.x, y: under },
      { x: right + gap, y: middle },
      { x: target.x - gap - width, y: middle },
    ].find(free);
    if (found) return found;
  }
}
