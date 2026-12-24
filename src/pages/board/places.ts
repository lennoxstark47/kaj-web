import type { Card, Column, Place } from '../../api/queries';

/** A place on the board. index counts the cards in the column without the one being moved. */
export type Spot = { columnId: string; index: number };

export const othersIn = (column: Column, key: string) =>
  column.issues.filter((card) => card.key !== key);

export function spotOf(columns: Column[], key: string): Spot | undefined {
  for (const column of columns) {
    const index = column.issues.findIndex((card) => card.key === key);
    if (index >= 0) return { columnId: column.id, index };
  }
  return undefined;
}

export const sameSpot = (a: Spot, b: Spot) => a.columnId === b.columnId && a.index === b.index;

/** What to tell the server: beside the card above, or the card below at the top of a column. */
export function placeAt(others: Card[], index: number): Place {
  const above = others[index - 1];
  const below = others[index];
  if (above) return { after: above.key };
  return below ? { before: below.key } : {};
}

/** Where an arrow key takes the card. It stays put at the edges. */
export function step(columns: Column[], key: string, from: Spot, arrow: string): Spot {
  const at = columns.findIndex((column) => column.id === from.columnId);
  const last = (column: Column) => othersIn(column, key).length;
  if (arrow === 'ArrowUp') return { ...from, index: Math.max(0, from.index - 1) };
  if (arrow === 'ArrowDown') {
    return { ...from, index: Math.min(last(columns[at]!), from.index + 1) };
  }
  const next = columns[at + (arrow === 'ArrowLeft' ? -1 : 1)];
  return next ? { columnId: next.id, index: Math.min(last(next), from.index) } : from;
}

/** "In review, position 2 of 3", for screen readers. */
export function describeSpot(columns: Column[], key: string, spot: Spot) {
  const column = columns.find((item) => item.id === spot.columnId)!;
  return `${column.name}, position ${spot.index + 1} of ${othersIn(column, key).length + 1}`;
}
