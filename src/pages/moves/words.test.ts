import { describe, expect, it } from 'vitest';
import { firstChoices, nobody, sayContents, twice } from './words';

const here = (id: string) => ({ id, name: id, placeholder: false });

describe('importing a project', () => {
  it('chooses who has the same address, and nobody twice', () => {
    const chosen = firstChoices([
      { id: 'a', suggested: here('x') },
      { id: 'b', suggested: here('x') },
      { id: 'c', suggested: null },
    ]);
    expect(chosen).toEqual({ a: 'x', b: nobody, c: nobody });
    expect(twice(chosen)).toBe(false);
    expect(twice({ ...chosen, c: 'x' })).toBe(true);
  });

  it('says what is in the file, without what is not', () => {
    const none = { issues: 1, comments: 0, sprints: 0, timeEntries: 0, rules: 0, pullRequests: 0 };
    expect(sayContents(none)).toBe('1 issue');
    expect(sayContents({ ...none, issues: 16, comments: 13, timeEntries: 2 })).toBe(
      '16 issues, 13 comments and 2 time entries',
    );
  });
});
