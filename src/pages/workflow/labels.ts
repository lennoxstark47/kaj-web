import { nodeSize, overlaps, pillSize, type Box, type Point } from './arrange';

/** Where the chip with a move's name goes. x and y are its middle. */
export type Chip = Point & { width: number };
export type Named = {
  id: string;
  path: string;
  /** The middle of the arrow, where a name goes if nothing is there. */
  label: Point;
  /** How wide the name would like to be. */
  width: number;
  /** Any narrower than this, and only an icon is shown. */
  least: number;
  /** The "Any status" label the arrow comes from. Its arrow is too short to hold a name. */
  pill?: Box | undefined;
};

export const chipHeight = 22;
/** What fits between two neighbours in a row, with the arrowhead still in sight. */
const narrow = 112;
/** Room for one icon and nothing else. */
export const iconWidth = 26;
const steps = 24;

/** Points along an arrow, evenly enough. It reads the lines and curves that routeBetween writes. */
export function alongPath(path: string): Point[] {
  const parts = path.match(/[MLC][^MLC]*/g) ?? [];
  const points: Point[] = [];
  for (const part of parts) {
    const n = (part.slice(1).match(/-?[\d.]+/g) ?? []).map(Number);
    const from = points.at(-1);
    if (!from) {
      points.push({ x: n[0]!, y: n[1]! });
      continue;
    }
    const to = { x: n.at(-2)!, y: n.at(-1)! };
    const [a, b] =
      n.length === 6
        ? [
            { x: n[0]!, y: n[1]! },
            { x: n[2]!, y: n[3]! },
          ]
        : [from, to];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const s = 1 - t;
      const at = (axis: 'x' | 'y') =>
        s ** 3 * from[axis] + 3 * s * s * t * a[axis] + 3 * s * t * t * b[axis] + t ** 3 * to[axis];
      points.push({ x: at('x'), y: at('y') });
    }
  }
  return points;
}

/** The point at a part of the way, 0 at the start and 1 at the end. */
function partWay(points: Point[], part: number): Point {
  const gaps = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y));
  let left = gaps.reduce((sum, gap) => sum + gap, 0) * part;
  for (const [i, gap] of gaps.entries()) {
    if (left <= gap && gap > 0) {
      const a = points[i]!;
      const b = points[i + 1]!;
      return { x: a.x + ((b.x - a.x) * left) / gap, y: a.y + ((b.y - a.y) * left) / gap };
    }
    left -= gap;
  }
  return points.at(-1)!;
}

const boxOf = ({ x, y, width }: Chip): Box => ({
  x: x - width / 2,
  y: y - chipHeight / 2,
  width,
  height: chipHeight,
});
const inside = ({ x, y }: Point, box: Box, room: number) =>
  x > box.x - room &&
  x < box.x + box.width + room &&
  y > box.y - room &&
  y < box.y + box.height + room;

/**
 * Finds a spot for every name, on its own arrow and clear of statuses, other names and, when it
 * can, other arrows. routeBetween knows one arrow at a time, so in a busy workflow the middles of
 * two arrows can meet. The name then slides along its arrow. Between two statuses that are close, it
 * becomes narrower, then an icon, and at last goes above or below them.
 */
export function placeChips(moves: Named[], boxes: Box[], allPaths: string[]): Map<string, Chip> {
  const lines = new Map(allPaths.map((path) => [path, alongPath(path)]));
  const placed = new Map<string, Chip>();
  const length = (move: Named) => {
    const points = lines.get(move.path) ?? [];
    return points.reduce(
      (sum, p, i) => sum + (i ? Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) : 0),
      0,
    );
  };
  // The shortest arrow has the least choice, so it goes first.
  const inTurn = moves
    .map((move) => ({ move, long: length(move) }))
    .sort((a, b) => a.long - b.long || (a.move.id < b.move.id ? -1 : 1));
  for (const { move, long } of inTurn) {
    const own = lines.get(move.path) ?? alongPath(move.path);
    const ends = [own[0]!, own.at(-1)!];
    const cost = (chip: Chip) => {
      const box = boxOf(chip);
      const hits = boxes.filter((other) => overlaps(box, other, 4)).length;
      const names = [...placed.values()].filter((other) => overlaps(box, boxOf(other), 4)).length;
      const covered = move.pill
        ? 0
        : Number(inside(ends[0]!, box, 3)) + Number(inside(ends[1]!, box, 11));
      const crossed = [...lines].filter(
        ([path, points]) => path !== move.path && points.some((point) => inside(point, box, 1)),
      ).length;
      // A status hides what is under it, so that is the worst.
      return 3000 * hits + 1000 * (names + covered) + 40 * crossed;
    };
    const spots = (width: number): (Chip & { far: number })[] => {
      if (move.pill) {
        const { x, y } = move.pill;
        const middle = { x: x + pillSize.width / 2, y: y + pillSize.height / 2 };
        const above = middle.y < ends[1]!.y;
        const beyond = (pillSize.height + chipHeight) / 2 + 4;
        const beside = (pillSize.width + width) / 2 + 4;
        return [
          { x: middle.x - beside, y: middle.y, width, far: 0 },
          { x: middle.x + beside, y: middle.y, width, far: 5 },
          { x: middle.x, y: middle.y + (above ? -beyond : beyond), width, far: 10 },
        ];
      }
      const middle = partWay(own, 0.5);
      const beside = (nodeSize.height + chipHeight) / 2 + 6;
      return [
        { ...move.label, width, far: 0 },
        // Halfway between the start and the arrowhead.
        { ...partWay(own, Math.max(0, 0.5 - 4 / long)), width, far: 1 },
        { x: middle.x, y: middle.y - beside, width, far: 300 },
        { x: middle.x, y: middle.y + beside, width, far: 305 },
        ...[0.5, 0.47, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82].map((part) => ({
          ...partWay(own, part),
          width,
          far: 2 + Math.abs(part - 0.5) * 60,
        })),
      ];
    };
    // What is free between the ends of a flat arrow, with its head in sight.
    const free = Math.floor(Math.abs(ends[1]!.x - ends[0]!.x)) - 18;
    const widths = [
      { width: move.width, worse: 0 },
      { width: narrow, worse: 100 },
      ...(!move.pill && free >= move.least && free < narrow ? [{ width: free, worse: 100 }] : []),
      { width: iconWidth, worse: 200 },
    ].filter(({ width, worse }) => worse === 0 || width < move.width);
    let best: { chip: Chip; cost: number } | undefined;
    for (const { width, worse } of widths) {
      // A cut name is worse than a name off the middle, and better than one on top of another.
      if (best && best.cost <= worse) break;
      for (const { far, ...chip } of spots(width)) {
        const total = cost(chip) + far + worse;
        if (!best || total < best.cost) best = { chip, cost: total };
      }
    }
    placed.set(move.id, best!.chip);
  }
  return placed;
}
