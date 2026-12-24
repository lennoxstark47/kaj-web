import { expect, it } from 'vitest';
import type { Board } from '../api/queries';
import { describeNews, newsIn, type News } from './claude-news';

const news = (key: string, at: string, more: Partial<News> = {}): News => ({
  key,
  at,
  action: 'moved',
  by: 'Priya Sen',
  status: 'In progress',
  ...more,
});
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

it('says one change in full, and several as one message', () => {
  expect(describeNews([])).toBeNull();
  expect(describeNews([news('MED-42', minutesAgo(4))])).toEqual({
    title: 'Claude moved MED-42 to In progress',
    detail: '4 min ago, for Priya Sen',
  });
  expect(describeNews([news('MED-7', minutesAgo(0), { action: 'created' })])).toEqual({
    title: 'Claude created MED-7',
    detail: 'Just now, for Priya Sen',
  });
  const five = [1, 2, 3, 4, 5].map((n) => news(`MED-${n}`, minutesAgo(n)));
  expect(describeNews(five)).toEqual({
    title: 'Claude changed 5 issues',
    detail: 'MED-1, MED-2, MED-3 and 2 more, for Priya Sen',
  });
});

it('finds what is newer than what was on screen', () => {
  const claude = (at: string) => ({ action: 'moved', at, by: 'Priya Sen' }) as const;
  const board = {
    hasIssues: true,
    columns: [
      {
        name: 'To do',
        issues: [
          { key: 'A', claude: claude('2026-01-01') },
          { key: 'B', claude: null },
        ],
      },
      { name: 'Done', issues: [{ key: 'C', claude: claude('2026-01-03') }] },
    ],
  } as unknown as Board;
  expect(newsIn(board, '2026-01-02')).toMatchObject([{ key: 'C', status: 'Done' }]);
  expect(newsIn(board, '2026-01-03')).toEqual([]);
});
