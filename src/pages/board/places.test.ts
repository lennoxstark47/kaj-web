import { describe, expect, it } from 'vitest';
import { moveCard, type Board, type Card } from '../../api/queries';
import { matches, type Filters } from './filters';
import { describeSpot, othersIn, placeAt, spotOf, step, stepInList } from './places';

const card = (key: string, more: Partial<Card> = {}): Card => ({
  key,
  type: 'task',
  title: `Title of ${key}`,
  priority: 'medium',
  points: null,
  dueOn: null,
  assignee: null,
  parent: null,
  sprintId: null,
  version: 1,
  claude: null,
  comments: 0,
  subtasks: { done: 0, total: 0 },
  ...more,
});
const board: Board = {
  hasIssues: true,
  sprint: null,
  columns: [
    { id: 'todo', name: 'To do', category: 'todo', issues: ['A', 'B', 'C'].map((k) => card(k)) },
    { id: 'doing', name: 'In progress', category: 'active', issues: [card('D')] },
    { id: 'done', name: 'Done', category: 'done', issues: [] },
  ],
};
const keysIn = (next: Board) => next.columns.map((c) => c.issues.map((i) => i.key).join(''));

describe('moving a card', () => {
  // Every card to every spot: what the person sees at once must match the spot they chose.
  it('puts it exactly where the line was', () => {
    for (const key of ['A', 'B', 'C', 'D']) {
      for (const column of board.columns) {
        const others = othersIn(column, key);
        for (let index = 0; index <= others.length; index += 1) {
          const next = moveCard(board, key, column.id, placeAt(others, index));
          expect(spotOf(next.columns, key)).toEqual({ columnId: column.id, index });
          expect(keysIn(next).join('').split('').sort().join('')).toBe('ABCD');
        }
      }
    }
  });

  it('goes after a card that is on screen, even when others are hidden', () => {
    // B is filtered out. Dropping D after A must not depend on B.
    const visible = [card('A'), card('C')];
    expect(keysIn(moveCard(board, 'D', 'todo', placeAt(visible, 1)))[0]).toBe('ADBC');
  });

  it('by arrow keys stops at the edges and keeps its height between columns', () => {
    const go = (from: { columnId: string; index: number }, arrow: string) =>
      step(board.columns, 'B', from, arrow);
    expect(go({ columnId: 'todo', index: 0 }, 'ArrowUp').index).toBe(0);
    expect(go({ columnId: 'todo', index: 2 }, 'ArrowDown').index).toBe(2);
    expect(go({ columnId: 'todo', index: 2 }, 'ArrowRight')).toEqual({
      columnId: 'doing',
      index: 1,
    });
    expect(go({ columnId: 'todo', index: 0 }, 'ArrowLeft')).toEqual({ columnId: 'todo', index: 0 });
    expect(go({ columnId: 'doing', index: 1 }, 'ArrowRight')).toEqual({
      columnId: 'done',
      index: 0,
    });
    expect(describeSpot(board.columns, 'B', { columnId: 'doing', index: 1 })).toBe(
      'In progress, position 2 of 2',
    );
  });
});

it('filters by text, assignee, epic and type together', () => {
  const all: Filters = { search: '', assignee: [], epic: [], type: [] };
  const mine = card('MED-7', {
    title: 'বাংলা ঠিকানা',
    type: 'bug',
    assignee: { id: 'me', name: 'Me' },
    parent: { key: 'MED-1', title: 'Checkout' },
  });
  expect(matches(mine, all)).toBe(true);
  expect(matches(mine, { ...all, search: 'ঠিকানা', assignee: ['me'], epic: ['MED-1'] })).toBe(true);
  expect(matches(mine, { ...all, search: 'med-7', type: ['bug'] })).toBe(true);
  expect(matches(mine, { ...all, assignee: ['none'] })).toBe(false);
  expect(matches(card('X'), { ...all, assignee: ['none', 'me'], epic: ['none'] })).toBe(true);
  expect(matches(mine, { ...all, type: ['story'], assignee: ['me'] })).toBe(false);
});

it('goes through every section of the backlog with up and down', () => {
  const lane = (id: string, ...keys: string[]) => ({
    id,
    name: id,
    issues: keys.map((key) => ({ key })),
  });
  const sections = [lane('six', 'A', 'B'), lane('seven'), lane('backlog', 'C')];
  const go = (columnId: string, index: number, arrow: string) =>
    stepInList(sections, 'A', { columnId, index }, arrow);
  expect(go('six', 0, 'ArrowUp')).toEqual({ columnId: 'six', index: 0 });
  expect(go('six', 0, 'ArrowDown')).toEqual({ columnId: 'six', index: 1 });
  expect(go('six', 1, 'ArrowDown')).toEqual({ columnId: 'seven', index: 0 });
  expect(go('seven', 0, 'ArrowDown')).toEqual({ columnId: 'backlog', index: 0 });
  expect(go('backlog', 1, 'ArrowDown')).toEqual({ columnId: 'backlog', index: 1 });
  expect(go('backlog', 0, 'ArrowUp')).toEqual({ columnId: 'seven', index: 0 });
  expect(go('seven', 0, 'ArrowUp')).toEqual({ columnId: 'six', index: 1 });
  expect(go('backlog', 1, 'ArrowLeft')).toEqual({ columnId: 'seven', index: 0 });
});
