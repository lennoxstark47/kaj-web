import { expect, it } from 'vitest';
import { monthName, readCents, sayDollars } from './money';

it('says money without hiding a small amount', () => {
  expect([0, 0.000012, 0.0099, 0.05, 5, 1000].map(sayDollars)).toEqual([
    '$0.00',
    'Less than $0.01',
    'Less than $0.01',
    '$0.05',
    '$5.00',
    '$1,000.00',
  ]);
});
it('reads an amount', () => {
  expect(['5', '$5', '5.5', '5,50', ' 0.05 ', '1000', '0'].map(readCents)).toEqual([
    500, 500, 550, 550, 5, 100_000, 0,
  ]);
  for (const wrong of ['', 'five', '-1', '1.234', '1000.01', '5 5']) {
    expect(readCents(wrong), wrong).toBeUndefined();
  }
});
it('names a month, wherever the computer is', () => {
  expect(monthName('2026-12')).toBe('December');
});
