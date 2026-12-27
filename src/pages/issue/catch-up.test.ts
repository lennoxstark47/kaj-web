import { describe, expect, it } from 'vitest';
import type { CatchUp, CatchUpDiscussion } from '../../api/queries';
import { sayCatchUp, whenInText, whoseComment } from './catch-up';

describe('the words of “Where this stands”', () => {
  it('give a time in the middle of a sentence', () => {
    const now = new Date('2026-12-27T12:00:00');
    const at = (text: string) => whenInText(new Date(text).toISOString(), now);
    expect(at('2026-12-27T11:59:50')).toBe('just now');
    expect(at('2026-12-27T11:56:00')).toBe('4 min ago');
    expect(at('2026-12-26T16:20:00')).toBe('yesterday 16:20');
    expect(at('2026-12-14T16:20:00')).toBe('14 Dec 16:20');
  });

  it('name who wrote a comment, and for whom Claude did', () => {
    const comment = {
      kind: 'comment' as const,
      id: '1',
      at: '2026-12-27T12:00:00Z',
      by: { id: 'p', name: 'Priya Sen' },
      rule: null,
    };
    expect(whoseComment({ ...comment, throughClaude: false })).toBe('Priya Sen’s comment');
    expect(whoseComment({ ...comment, throughClaude: true })).toBe(
      'Claude’s comment for Priya Sen',
    );
  });

  it('are read out in short', () => {
    const known: CatchUp = {
      finishedAt: null,
      waitingFor: [],
      changes: [],
      discussion: { ai: 'ready', version: 'a' },
    };
    const read: CatchUpDiscussion = {
      decided: [{ text: 'Two at most.', sources: [] }],
      open: [],
      writtenAt: '2026-12-27T12:00:00Z',
      version: 'a',
      read: 6,
      total: 6,
    };
    expect(sayCatchUp(undefined, undefined, false)).toBe('');
    expect(sayCatchUp(known, undefined, true)).toBe(
      'AI is reading the comments. Waiting for nothing that Kaj can see.',
    );
    expect(sayCatchUp(known, read, false)).toBe(
      '1 decided. Nothing still open. Waiting for nothing that Kaj can see.',
    );
    expect(sayCatchUp({ ...known, finishedAt: '2026-12-27T12:00:00Z' }, undefined, false)).toBe(
      'Finished.',
    );
  });
});
