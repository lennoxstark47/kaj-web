import type { IssueChanges } from '../api/queries';

type Points = NonNullable<IssueChanges['points']>;
const choices = { 1: true, 2: true, 3: true, 5: true, 8: true, 13: true } satisfies Record<
  Points,
  true
>;
const values = Object.keys(choices).map(Number) as Points[];

export function pointOptions(current: number | null = null) {
  const numbers = current !== null && !(current in choices) ? [current, ...values] : values;
  return [
    { value: 'none', label: 'None' },
    ...numbers.map((value) => ({ value: String(value), label: String(value) })),
  ];
}

export const pointValue = (value: string) => values.find((n) => String(n) === value) ?? null;

export const pointsHint = (points: number | null, type: string) =>
  points === 13 && type !== 'epic' ? '13 is too big for one issue. Break it down.' : undefined;
