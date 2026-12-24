import { describe, expect, it } from 'vitest';
import { byIssue, dayColumn, mondayOf, shownDays, totalOf, weekName } from './week';

describe('weeks', () => {
  it('start on Monday', () => {
    expect(mondayOf('2026-12-21')).toBe('2026-12-21');
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });
  it('are named by their working days', () => {
    expect(weekName('2026-12-21', '2026-12-24')).toBe('21 to 25 December');
    expect(weekName('2026-11-30', '2026-12-24')).toBe('30 November to 4 December');
    expect(weekName('2026-12-28', '2026-12-24')).toBe('28 December to 1 January 2027');
    expect(weekName('2025-12-01', '2026-12-24')).toBe('1 to 5 December 2025');
  });
  it('show the weekend only when there is time on it', () => {
    const days = (sat: number, sun: number) =>
      shownDays({ week: '2026-12-21', days: [60, 0, 0, 0, 0, sat, sun] }).map(({ day }) =>
        dayColumn(day),
      );
    expect(days(0, 0)).toEqual(['Mon 21', 'Tue 22', 'Wed 23', 'Thu 24', 'Fri 25']);
    expect(days(0, 30).slice(5)).toEqual(['Sun 27']);
  });
});

it('groups the same time by issue', () => {
  const person = (id: string, issues: [string, number][]) => ({
    person: { id, name: id },
    own: false,
    sheet: null,
    days: [0, 0, 0, 0, 0, 0, 0],
    minutes: 0,
    issues: issues.map(([key, minutes]) => ({
      key,
      title: key,
      type: 'task' as const,
      days: [minutes, 0, 0, 0, 0, 0, 0],
      minutes,
    })),
  });
  const rows = byIssue([
    person('Arif', [
      ['MED-10', 60],
      ['MED-9', 30],
    ]),
    person('Priya', [['MED-10', 15]]),
  ]);
  expect(rows.map((row) => [row.key, row.minutes, row.people.length])).toEqual([
    ['MED-9', 30, 1],
    ['MED-10', 75, 2],
  ]);
  expect(totalOf(rows)[0]).toBe(105);
});
