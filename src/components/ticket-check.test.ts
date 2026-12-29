import { describe, expect, it } from 'vitest';
import type { TicketFinding } from '../api/queries';
import { findWord } from './find-word';
import { sayFindings } from './ticket-check';

const finding = (title: string): TicketFinding => ({
  kind: 'end',
  title,
  detail: null,
  add: null,
  pieces: [],
  words: [],
});

describe('findWord', () => {
  const show = (text: string, words: string[]) => {
    const place = findWord(text, words);
    return place && text.slice(place.from, place.to);
  };
  it('finds the first word that stands by itself, whatever its capitals', () => {
    expect(show('Fetch it, etc.', ['etc'])).toBe('etc');
    expect(findWord('Fetch it, etc.', ['etc'])).toEqual({ from: 10, to: 13 });
    expect(show('Clean up and Improve it', ['improve', 'clean up'])).toBe('Clean up');
    expect(show('A user-friendly page', ['user-friendly'])).toBe('user-friendly');
  });
  it('finds nothing inside other words', () => {
    expect(show('Fetch the improvement', ['etc', 'improve'])).toBeNull();
    expect(show('ঠিকানাetc', ['etc'])).toBeNull();
  });
});

describe('sayFindings', () => {
  it('reads out how many there are and what they are', () => {
    expect(sayFindings([])).toBe('Clear enough to start.');
    expect(sayFindings([finding('It’s very short')])).toBe(
      'One thing could be clearer: It’s very short.',
    );
    expect(sayFindings([finding('A'), finding('B')])).toBe('2 things could be clearer: A. B.');
    expect(sayFindings([finding('Finished?'), finding('B')])).toBe(
      '2 things could be clearer: Finished? B.',
    );
  });
});
