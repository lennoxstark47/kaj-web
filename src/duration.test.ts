import { describe, expect, it } from 'vitest';
import { durationProblem, hoursOf, readDuration, sayHours, writeDuration } from './duration';

describe('reading a time', () => {
  it.each([
    ['1h 30m', 90],
    ['1.5h', 90],
    ['1,5 h', 90],
    ['.5h', 30],
    ['1h30', 90],
    ['1h30m', 90],
    [' 2 H ', 120],
    ['2 hours', 120],
    ['1 hour 5 minutes', 65],
    ['45m', 45],
    ['90 min', 90],
    ['1:30', 90],
    ['0.33h', 20],
    ['0h', 0],
    ['24h', 1440],
  ])('%s is %i minutes', (text, expected) => {
    expect(readDuration(text)).toBe(expected);
  });
  it.each([
    '',
    '2',
    '1.5',
    'an hour',
    '1d',
    '-1h',
    '1h 75m',
    '1:75',
    '1.5m',
    '1h -5m',
    'h',
    '1e3h',
  ])("doesn't guess at %j", (text) => {
    expect(readDuration(text)).toBeUndefined();
  });
  it('says what to change', () => {
    expect(durationProblem('')).toMatch(/^Enter a time/);
    expect(durationProblem('2')).toBe('Add h or m, such as 2h or 2m');
    expect(durationProblem('soon')).toMatch(/^Use hours and minutes/);
  });
});

describe('showing a time', () => {
  it('writes back what it can read again', () => {
    for (const minutes of [1, 45, 60, 90, 1439, 1440, 60_000]) {
      expect(readDuration(writeDuration(minutes))).toBe(minutes);
    }
    expect(writeDuration(90)).toBe('1h 30m');
    expect(writeDuration(0)).toBe('0m');
  });
  it('shows hours without needless digits', () => {
    expect([330, 60, 80, 15, 0].map(hoursOf)).toEqual(['5.5', '1', '1.33', '0.25', '0']);
    expect(sayHours(2340)).toBe('39 h');
  });
});
