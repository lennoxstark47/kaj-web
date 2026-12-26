import { arrange, grid, nodeSize, type Point } from './arrange';
import { placeStatuses, type Draft } from './draft';

/** Where each status shows: its saved place, or one worked out for it. */
export const shownPlaces = (draft: Draft): Map<string, Point> =>
  arrange(draft.statuses, draft.moves, { keep: true });

const isPlaced = (status: { x: number | null; y: number | null }) =>
  status.x !== null && status.y !== null;

/**
 * Keeps every status where it was on screen while something else changes. Without this, a place that
 * was only worked out would be worked out again, and the whole drawing would jump.
 */
export function keepPlaces(before: Draft, after: Draft): Draft {
  if (after.statuses.every(isPlaced)) return after;
  const was = shownPlaces(before);
  const loose = after.statuses.filter((status) => !isPlaced(status));
  const kept = placeStatuses(
    after,
    new Map(loose.flatMap(({ id }) => (was.has(id) ? [[id, was.get(id)!] as const] : []))),
  );
  return placeStatuses(kept, shownPlaces(kept));
}

/** A new status goes where the arrow was dropped, with its nearest side at the end of the arrow. */
export function beside(draft: Draft, from: string, at: Point): Point {
  // Where it is on screen: most statuses have no saved place at first.
  const left = shownPlaces(draft).get(from)?.x ?? at.x;
  const snap = (n: number) => Math.round(n / grid) * grid;
  const x =
    at.x >= left + nodeSize.width
      ? at.x
      : at.x <= left
        ? at.x - nodeSize.width
        : at.x - nodeSize.width / 2;
  return { x: snap(x), y: snap(at.y - nodeSize.height / 2) };
}
