import { describe, expect, it } from 'vitest';
import { describeMark, shortAgoInText } from './components/pull-request';
import { labelsFor } from './pages/github/labels';

describe('the mark on a card', () => {
  it.each([
    [{ total: 1, merged: 0, state: 'draft' as const }, 'Draft'],
    [{ total: 1, merged: 1, state: 'merged' as const }, 'Merged'],
    [{ total: 2, merged: 1, state: null }, '1/2 merged'],
    [{ total: 3, merged: 0, state: null }, '0/3 merged'],
  ])('%o is %s', (mark, text) => expect(describeMark(mark)).toBe(text));
});

it('says when in the middle of a sentence', () => {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  expect(shortAgoInText(ago(0))).toBe('just now');
  expect(shortAgoInText(ago(12))).toBe('12 min ago');
});

it('names a repository with its account only when two have the same name', () => {
  const names = labelsFor([
    { id: '1', name: 'shebok-health/web-shop' },
    { id: '2', name: 'shebok-labs/web-shop' },
    { id: '3', name: 'shebok-labs/map-tiles' },
  ]);
  expect([...names.values()]).toEqual([
    'shebok-health/web-shop',
    'shebok-labs/web-shop',
    'map-tiles',
  ]);
});
