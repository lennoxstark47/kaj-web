import { describe, expect, it } from 'vitest';
import { ApiError } from './api/client';
import { formErrors } from './api/errors';
import { initials } from './components/identity';
import { safeNext } from './pages/safe-next';
import { suggestKey } from './pages/suggest-key';
import { calendarDate, calendarDateWithWeekday, createdOn, timeAgo, timeWithClock } from './time';

describe('times', () => {
  const now = new Date(2026, 11, 24, 15, 0);
  const at = (...parts: [number, number, number, number, number]) =>
    new Date(...parts).toISOString();
  it.each([
    [at(2026, 11, 24, 15, 0), 'Just now'],
    [at(2026, 11, 24, 14, 56), '4 min ago'],
    [at(2026, 11, 24, 14, 0), '1 hour ago'],
    [at(2026, 11, 24, 9, 0), '6 hours ago'],
    [at(2026, 11, 23, 9, 0), 'Yesterday'],
    [at(2026, 2, 12, 9, 0), '12 March'],
    [at(2025, 2, 12, 9, 0), '12 March 2025'],
  ])('%s is %s', (iso, text) => expect(timeAgo(iso, now)).toBe(text));

  it('adds the clock to older times', () => {
    expect(timeWithClock(at(2026, 11, 24, 14, 56), now)).toBe('4 min ago');
    expect(timeWithClock(at(2026, 11, 23, 16, 20), now)).toBe('Yesterday, 16:20');
    expect(timeWithClock(at(2026, 11, 14, 9, 5), now)).toBe('14 Dec, 09:05');
  });

  it('keeps a due date on its own day', () => {
    expect(calendarDate('2026-12-29', now)).toBe('29 Dec');
    expect(calendarDate('2027-01-02', now)).toBe('2 Jan 2027');
    expect(calendarDateWithWeekday('2026-12-29', now)).toBe('Tue 29 Dec');
  });

  it('says when something was created', () => {
    expect(createdOn(at(2026, 11, 24, 1, 0), now)).toBe('Created today');
    expect(createdOn(at(2026, 11, 23, 23, 0), now)).toBe('Created yesterday');
    expect(createdOn(at(2026, 10, 2, 9, 0), now)).toBe('Created 2 November');
  });
});

describe('the page after signing in', () => {
  const origin = 'https://kaj.example.com';
  it('stays inside Kaj', () => {
    expect(safeNext('/w/shebok/MED?a=1', origin)).toBe('/w/shebok/MED?a=1');
    for (const bad of [
      null,
      '',
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      '/\t/evil.example',
    ])
      expect(safeNext(bad, origin)).toBe('/');
  });
});

it('suggests a project key from the name', () => {
  expect(suggestKey('Medicine delivery')).toBe('MED');
  expect(suggestKey('3D étude')).toBe('DET');
  expect(suggestKey('ঔষধ')).toBe('');
});

it('makes initials, in Bangla too', () => {
  expect(initials('Nadia Rahman')).toBe('NR');
  expect(initials('  Priya  ')).toBe('P');
  expect(initials('নাদিয়া রহমান')).toBe('নার');
});

it('puts an error beside its field, or on the form when the field is not there', () => {
  const error = new ApiError(400, 'invalid_request', 'Enter a name', {
    fields: { name: 'Enter a name' },
  });
  expect(formErrors(error, ['name'])).toEqual({
    fields: { name: 'Enter a name' },
    form: undefined,
  });
  expect(formErrors(error, ['email'])).toEqual({ fields: {}, form: 'Enter a name' });
});
