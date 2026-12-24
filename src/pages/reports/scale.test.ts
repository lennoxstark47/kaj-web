import { expect, it } from 'vitest';
import { axisTicks, namedDays } from './scale';

it('gives an axis round steps that reach the highest value', () => {
  expect(axisTicks(27)).toEqual([0, 10, 20, 30]);
  expect(axisTicks(30)).toEqual([0, 10, 20, 30]);
  expect(axisTicks(0)).toEqual([0, 1]);
  expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
  expect(axisTicks(130)).toEqual([0, 50, 100, 150]);
});
it('names the first and last day and some between', () => {
  expect(namedDays(15)).toEqual([0, 3, 6, 9, 12, 14]);
  expect(namedDays(1)).toEqual([0]);
  expect(namedDays(6)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(namedDays(14).at(-1)).toBe(13);
});
