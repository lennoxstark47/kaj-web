import { describe, expect, it } from 'vitest';
import { branchName, describeMark, shortAgoInText } from './components/pull-request';
import { labelsFor } from './pages/github/labels';

describe('the name of a branch', () => {
  it.each([
    [
      'Split one order across two pharmacies',
      'med-42-split-one-order-across-two-pharmacies',
      'the title in small letters',
    ],
    ['Show the rider’s “live” location!', 'med-42-show-the-riders-live-location', 'no signs'],
    ['Ouvrir le café à Noël', 'med-42-ouvrir-le-cafe-a-noel', 'letters without accents'],
    ['একটি অর্ডার ভাগ করুন', 'med-42', 'only the key when no letter can be used'],
    ['', 'med-42', 'only the key without a title'],
    ['--force; rm -rf ~', 'med-42-force-rm-rf', 'nothing that a shell would read'],
    ['3 codes an hour', 'med-42-3-codes-an-hour', 'a number that starts the title'],
    ['Follow up MED 7 and PHR-12', 'med-42-follow-up-med7-and-phr12', 'no second key'],
  ])('%s', (title, name) => expect(branchName('MED-42', title)).toBe(name));

  it('stops at a whole word', () => {
    const name = branchName('MED-42', 'Remind people '.repeat(20));
    expect(name).toBe('med-42-remind-people-remind-people-remind-people-remind');
    expect(branchName('MED-42', 'x'.repeat(300))).toBe('med-42');
  });
});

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
