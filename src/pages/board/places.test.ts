import { describe, expect, it } from 'vitest';
import { moveCard, type Board, type Card } from '../../api/queries';
import { matches, type Filters } from './filters';
import {
  describeSpot,
  lanesOf,
  othersIn,
  placeAt,
  spotOf,
  step,
  stepInList,
  type BoardLane,
} from './places';

const card = (key: string, statusId = 'todo', more: Partial<Card> = {}): Card => ({
  key,
  branch: key.toLowerCase(),
  statusId,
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
const status = (id: string, name: string, category: 'todo' | 'active' | 'done') => ({
  id,
  name,
  category,
});
const board: Board = {
  hasIssues: true,
  offBoard: 0,
  sprint: null,
  workflow: 'open',
  moves: [],
  columns: [
    {
      id: 'c-todo',
      name: 'To do',
      statuses: [status('todo', 'To do', 'todo')],
      minCards: null,
      maxCards: null,
      cards: 3,
      issues: ['A', 'B', 'C'].map((k) => card(k)),
    },
    {
      id: 'c-doing',
      name: 'In progress',
      statuses: [status('doing', 'In progress', 'active')],
      minCards: null,
      maxCards: null,
      cards: 1,
      issues: [card('D', 'doing')],
    },
    {
      id: 'c-done',
      name: 'Done',
      statuses: [status('done', 'Done', 'done')],
      minCards: null,
      maxCards: null,
      cards: 0,
      issues: [],
    },
  ],
};
const lanes: BoardLane[] = lanesOf(board.columns);
const keysIn = (next: Board) => next.columns.map((c) => c.issues.map((i) => i.key).join(''));

describe('moving a card', () => {
  // Every card to every spot: what the person sees at once must match the spot they chose.
  it('puts it exactly where the line was', () => {
    for (const key of ['A', 'B', 'C', 'D']) {
      for (const lane of lanes) {
        const others = othersIn(lane, key);
        for (let index = 0; index <= others.length; index += 1) {
          const next = moveCard(board, key, lane.id, placeAt(others, index));
          expect(spotOf(lanesOf(next.columns), key)).toEqual({ columnId: lane.id, index });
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
      step(lanes, 'B', from, arrow);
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
    expect(describeSpot(lanes, 'B', { columnId: 'doing', index: 1 })).toBe(
      'In progress, position 2 of 2',
    );
  });
});

describe('a column with two statuses', () => {
  const twoStatuses: Board = {
    ...board,
    columns: [
      board.columns[0]!,
      {
        ...board.columns[1]!,
        name: 'Doing',
        statuses: [
          status('doing', 'In progress', 'active'),
          status('blocked', 'Blocked', 'active'),
        ],
        cards: 3,
        issues: [card('D', 'doing'), card('E', 'blocked'), card('F', 'doing')],
      },
      board.columns[2]!,
    ],
  };
  const split = lanesOf(twoStatuses.columns);

  it('gives each status its own lane, keeping the order the column shows', () => {
    expect(split.map((lane) => [lane.id, lane.issues.map((i) => i.key)])).toEqual([
      ['todo', ['A', 'B', 'C']],
      ['doing', ['D', 'F']],
      ['blocked', ['E']],
      ['done', []],
    ]);
    expect(split[1]!.name).toBe('Doing, In progress');
    expect(split[0]!.name).toBe('To do');
  });

  it('steps through the statuses one by one, and says where it is', () => {
    const go = (columnId: string, index: number, arrow: string) =>
      step(split, 'A', { columnId, index }, arrow);
    expect(go('todo', 0, 'ArrowRight')).toEqual({ columnId: 'doing', index: 0 });
    expect(go('doing', 0, 'ArrowRight')).toEqual({ columnId: 'blocked', index: 0 });
    expect(go('blocked', 0, 'ArrowLeft')).toEqual({ columnId: 'doing', index: 0 });
    expect(describeSpot(split, 'A', { columnId: 'blocked', index: 0 })).toBe(
      'Doing, Blocked, position 1 of 2',
    );
  });

  it('moves a card to the other status in the same column', () => {
    const next = moveCard(twoStatuses, 'F', 'blocked', placeAt(split[2]!.issues, 1));
    const after = lanesOf(next.columns);
    expect(after[1]!.issues.map((i) => i.key)).toEqual(['D']);
    expect(after[2]!.issues.map((i) => i.key)).toEqual(['E', 'F']);
    expect(next.columns[1]!.issues.map((i) => i.key)).toEqual(['D', 'E', 'F']);
  });
});

it('filters by text, assignee, epic and type together', () => {
  const all: Filters = { search: '', assignee: [], epic: [], type: [] };
  const mine = card('MED-7', 'todo', {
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
