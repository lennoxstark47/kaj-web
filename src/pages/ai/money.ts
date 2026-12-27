/** "$0.05". A little more than nothing is never shown as nothing. */
export function sayDollars(dollars: number) {
  if (dollars > 0 && dollars < 0.01) return 'Less than $0.01';
  return `$${dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** What was typed, in cents. Undefined means that it isn't an amount from $0 to $1,000. */
export function readCents(text: string) {
  const amount = /^\$?\s*(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!amount) return undefined;
  const cents = Number(amount[1]) * 100 + Number((amount[2] ?? '').padEnd(2, '0'));
  return cents <= 100_000 ? cents : undefined;
}

/** "December", for 2026-12. */
export const monthName = (month: string) =>
  new Date(`${month}-15T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
