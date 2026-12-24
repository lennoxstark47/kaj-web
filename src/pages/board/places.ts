import type { Place } from '../../api/queries';

type Keyed = { key: string };
/** A column on the board, or a section of the backlog. */
export type Lane<T extends Keyed = Keyed> = { id: string; name: string; issues: T[] };
/** A place in one. index counts its issues without the one being moved. */
export type Spot = { columnId: string; index: number };

export const othersIn = <T extends Keyed>(column: Lane<T>, key: string) =>
  column.issues.filter((card) => card.key !== key);

export function spotOf(columns: Lane[], key: string): Spot | undefined {
  for (const column of columns) {
    const index = column.issues.findIndex((card) => card.key === key);
    if (index >= 0) return { columnId: column.id, index };
  }
  return undefined;
}

export const sameSpot = (a: Spot, b: Spot) => a.columnId === b.columnId && a.index === b.index;

/** What to tell the server: beside the card above, or the card below at the top of a column. */
export function placeAt(others: Keyed[], index: number): Place {
  const above = others[index - 1];
  const below = others[index];
  if (above) return { after: above.key };
  return below ? { before: below.key } : {};
}

/** Where an arrow key takes a card on the board. It stays put at the edges. */
export function step(columns: Lane[], key: string, from: Spot, arrow: string): Spot {
  const at = columns.findIndex((column) => column.id === from.columnId);
  const last = (column: Lane) => othersIn(column, key).length;
  if (arrow === 'ArrowUp') return { ...from, index: Math.max(0, from.index - 1) };
  if (arrow === 'ArrowDown') {
    return { ...from, index: Math.min(last(columns[at]!), from.index + 1) };
  }
  const next = columns[at + (arrow === 'ArrowLeft' ? -1 : 1)];
  return next ? { columnId: next.id, index: Math.min(last(next), from.index) } : from;
}

/** The same in the backlog, where sections are below each other, so up and down go through all of them. */
export function stepInList(sections: Lane[], key: string, from: Spot, arrow: string): Spot {
  const at = sections.findIndex((section) => section.id === from.columnId);
  const last = (section: Lane) => othersIn(section, key).length;
  const above = sections[at - 1];
  const below = sections[at + 1];
  if (arrow === 'ArrowUp') {
    if (from.index > 0) return { ...from, index: from.index - 1 };
    return above ? { columnId: above.id, index: last(above) } : from;
  }
  if (arrow === 'ArrowDown') {
    if (from.index < last(sections[at]!)) return { ...from, index: from.index + 1 };
    return below ? { columnId: below.id, index: 0 } : from;
  }
  // Left and right skip the rest of the section.
  const next = arrow === 'ArrowLeft' ? above : below;
  return next ? { columnId: next.id, index: 0 } : from;
}

/** "In review, position 2 of 3", for screen readers. */
export function describeSpot(columns: Lane[], key: string, spot: Spot) {
  const column = columns.find((item) => item.id === spot.columnId)!;
  return `${column.name}, position ${spot.index + 1} of ${othersIn(column, key).length + 1}`;
}
