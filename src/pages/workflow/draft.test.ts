import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkflowSettings } from '../../api/queries';
import {
  addStatus,
  asksWhereTo,
  bodyOf,
  canConnect,
  change,
  chooseWorkflow,
  draftOf,
  moveId,
  newId,
  placeStatuses,
  problemsFor,
  putMove,
  redo,
  removeMove,
  removeStatus,
  renameStatus,
  sameAs,
  sayMove,
  setCategory,
  startHistory,
  straightLine,
  undo,
  warningsFor,
  whyItStays,
  type Draft,
  type DraftMove,
} from './draft';

const move = (from: string | null, to: string, more: Partial<DraftMove> = {}): DraftMove => ({
  name: null,
  fromStatusId: from,
  toStatusId: to,
  who: 'anyone',
  requiredFields: [],
  subtasksDone: false,
  ...more,
});
const settings: WorkflowSettings = {
  settingsVersion: 4,
  workflow: 'restricted',
  statuses: [
    { id: 'todo', name: 'To do', category: 'todo', x: null, y: null, issues: 3, rules: [] },
    { id: 'doing', name: 'In progress', category: 'active', x: 200, y: 0, issues: 1, rules: [] },
    { id: 'review', name: 'In review', category: 'active', x: 400, y: 0, issues: 0, rules: [] },
    { id: 'done', name: 'Done', category: 'done', x: 600, y: 0, issues: 9, rules: [] },
  ],
  moves: [move('todo', 'doing'), move('doing', 'review'), move('review', 'done')],
};
const start = draftOf(settings);
const open: Draft = { ...start, workflow: 'open', moves: [] };
const ids = (draft: Draft) => draft.statuses.map(({ id }) => id);
const moveIds = (draft: Draft) => draft.moves.map(moveId);
const statusIn = (draft: Draft, id: string) => draft.statuses.find((status) => status.id === id)!;
const testing = {
  id: 'new',
  name: 'Testing',
  category: 'active' as const,
  x: 10.4,
  y: 20.6,
};

describe('a draft', () => {
  it('starts as what is saved, with nothing new or removed', () => {
    expect(start.settingsVersion).toBe(4);
    expect(start.statuses.every((status) => !status.isNew)).toBe(true);
    expect(statusIn(start, 'doing')).toMatchObject({ x: 200, y: 0, issues: 1, rules: [] });
    expect(start.removed).toEqual([]);
  });

  it('is sent with whole numbers for places, trimmed names, and no empty move names', () => {
    let draft = addStatus(start, { ...testing, name: ' Testing ' });
    draft = putMove(draft, null, move('new', 'done', { name: '  ' }));
    draft = putMove(draft, null, move(null, 'todo', { name: ' Start again ' }));
    const body = bodyOf(draft);
    expect(body).toMatchObject({ settingsVersion: 4, workflow: 'restricted', removed: [] });
    expect(body.statuses).toHaveLength(5);
    expect(body.statuses.find(({ id }) => id === 'new')).toEqual({
      id: 'new',
      isNew: true,
      name: 'Testing',
      category: 'active',
      x: 10,
      y: 21,
    });
    expect(body.moves.slice(-2).map(({ name }) => name)).toEqual([null, 'Start again']);
  });

  it('never sends half a place', () => {
    const half = { ...start, statuses: [{ ...start.statuses[0]!, x: 5, y: null }] };
    expect(bodyOf(half).statuses[0]).toMatchObject({ x: null, y: null });
  });
});

describe('ids for new statuses', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('are version 4 uuids, each its own', () => {
    const made = Array.from({ length: 200 }, newId);
    expect(new Set(made).size).toBe(200);
    for (const id of made) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });

  it('are made without randomUUID, which plain http does not have', () => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(255) });
    expect(newId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });
});

describe('statuses', () => {
  it('are added after the last of their category, as their column will be', () => {
    expect(ids(addStatus(start, testing))).toEqual(['todo', 'doing', 'review', 'new', 'done']);
    expect(ids(addStatus(start, { ...testing, category: 'todo' }))[1]).toBe('new');
    expect(ids(addStatus(start, { ...testing, category: 'done' })).at(-1)).toBe('new');
    expect(statusIn(addStatus(start, testing), 'new')).toMatchObject({ isNew: true, issues: 0 });
  });

  it('are added after an earlier category when theirs is empty, else first', () => {
    const without = (category: string) => ({
      ...start,
      statuses: start.statuses.filter((status) => status.category !== category),
    });
    expect(ids(addStatus(without('active'), testing))).toEqual(['todo', 'new', 'done']);
    expect(ids(addStatus(without('todo'), { ...testing, category: 'todo' }))[0]).toBe('new');
  });

  it('change their name and category, and leave the others alone', () => {
    const draft = setCategory(renameStatus(start, 'review', 'Checking'), 'review', 'done');
    expect(statusIn(draft, 'review')).toMatchObject({ name: 'Checking', category: 'done' });
    expect(statusIn(draft, 'doing')).toBe(statusIn(start, 'doing'));
    expect(statusIn(start, 'review').name).toBe('In review');
  });

  it('are placed many at once', () => {
    const draft = placeStatuses(
      start,
      new Map([
        ['todo', { x: 8, y: 16 }],
        ['done', { x: 80, y: 24 }],
        ['gone', { x: 1, y: 1 }],
      ]),
    );
    expect(statusIn(draft, 'todo')).toMatchObject({ x: 8, y: 16 });
    expect(statusIn(draft, 'done')).toMatchObject({ x: 80, y: 24 });
    expect(statusIn(draft, 'doing')).toMatchObject({ x: 200, y: 0 });
    expect(draft.statuses).toHaveLength(4);
  });

  it('stay when they are the last To do or Done', () => {
    expect(whyItStays(start, statusIn(start, 'todo'))).toBe(
      'A project keeps at least one To do status.',
    );
    expect(whyItStays(start, statusIn(start, 'done'))).toBe(
      'A project keeps at least one Done status.',
    );
    expect(whyItStays(start, statusIn(start, 'doing'))).toBeNull();
    const two = addStatus(start, { ...testing, category: 'done' });
    expect(whyItStays(two, statusIn(two, 'done'))).toBeNull();
  });
});

describe('removing a status', () => {
  it('takes its moves with it and says where its issues go', () => {
    const draft = removeStatus(putMove(start, null, move(null, 'review')), 'review', 'done');
    expect(ids(draft)).toEqual(['todo', 'doing', 'done']);
    expect(moveIds(draft)).toEqual(['todo>doing']);
    expect(bodyOf(draft).removed).toEqual([{ id: 'review', moveTo: 'done' }]);
  });

  it('says nothing about a new one, which the server never knew', () => {
    const draft = removeStatus(
      putMove(addStatus(start, testing), null, move('new', 'done')),
      'new',
      'doing',
    );
    expect(draft).toEqual(start);
  });

  it('sends issues on when the place they were going is removed too', () => {
    const first = removeStatus(start, 'doing', 'review');
    expect(asksWhereTo(first, statusIn(first, 'review'))).toBe(true);
    expect(bodyOf(removeStatus(first, 'review', 'done')).removed).toEqual([
      { id: 'doing', moveTo: 'done' },
      { id: 'review', moveTo: 'done' },
    ]);
    const toNew = removeStatus(addStatus(start, testing), 'doing', 'new');
    expect(asksWhereTo(toNew, statusIn(toNew, 'new'))).toBe(true);
    expect(bodyOf(removeStatus(toNew, 'new', 'todo')).removed).toEqual([
      { id: 'doing', moveTo: 'todo' },
    ]);
  });

  it('asks only when something has to move, and picks a place itself otherwise', () => {
    expect(asksWhereTo(start, statusIn(start, 'doing'))).toBe(true);
    expect(asksWhereTo(start, statusIn(start, 'review'))).toBe(false);
    expect(bodyOf(removeStatus(start, 'review')).removed).toEqual([
      { id: 'review', moveTo: 'doing' },
    ]);
    // Itself is no answer.
    expect(removeStatus(start, 'review', 'review').removed[0]!.moveTo).toBe('doing');
    // None left of its category, so the first.
    const one = removeStatus(start, 'review', 'doing');
    expect(removeStatus(one, 'doing').removed.every(({ moveTo }) => moveTo === 'todo')).toBe(true);
  });

  it('does not ask about the issues of a status that had none', () => {
    const two = addStatus({ ...start, removed: [] }, testing);
    const empty = removeStatus(two, 'review', 'new');
    expect(bodyOf(empty).removed).toEqual([{ id: 'review', moveTo: 'new' }]);
    expect(asksWhereTo(empty, statusIn(empty, 'new'))).toBe(false);
  });

  it('changes nothing for a status that is not there, or the only one', () => {
    expect(removeStatus(start, 'gone', 'todo')).toBe(start);
    const only = { ...start, statuses: [start.statuses[0]!] };
    expect(removeStatus(only, 'todo')).toBe(only);
  });
});

describe('moves', () => {
  it('are named by where they start and end', () => {
    expect(moveId(move('todo', 'done'))).toBe('todo>done');
    expect(moveId(move(null, 'done'))).toBe('any>done');
    expect(sayMove(move('todo', 'doing'), start.statuses)).toBe('To do to In progress');
    expect(sayMove(move(null, 'done'), start.statuses)).toBe('Any status to Done');
  });

  it('are added last, and changed where they are', () => {
    expect(moveIds(putMove(start, null, move(null, 'done')))).toEqual([
      ...moveIds(start),
      'any>done',
    ]);
    const changed = putMove(start, 'doing>review', move('doing', 'done', { name: 'Skip review' }));
    expect(moveIds(changed)).toEqual(['todo>doing', 'doing>done', 'review>done']);
    expect(changed.moves[1]!.name).toBe('Skip review');
  });

  it('are never two for one pair', () => {
    const again = putMove(start, null, move('todo', 'doing', { name: 'Start work' }));
    expect(moveIds(again)).toEqual(['doing>review', 'review>done', 'todo>doing']);
    const onto = putMove(start, 'todo>doing', move('doing', 'review', { name: 'Check' }));
    expect(moveIds(onto)).toEqual(['doing>review', 'review>done']);
    expect(onto.moves[0]!.name).toBe('Check');
  });

  it('are removed one at a time', () => {
    expect(moveIds(removeMove(start, 'doing>review'))).toEqual(['todo>doing', 'review>done']);
  });

  it('can be drawn only where there is none, and never to the same status', () => {
    expect(canConnect(start, 'todo', 'done')).toBeNull();
    expect(canConnect(start, null, 'done')).toBeNull();
    expect(canConnect(start, 'doing', 'todo')).toBeNull(); // The way back is its own move.
    expect(canConnect(start, 'todo', 'todo')).toMatch(/can’t lead to the status it starts from/);
    expect(canConnect(start, 'todo', 'doing')).toBe('That move is already in the list.');
    expect(canConnect(open, 'todo', 'done')).toMatch(/open workflow/);
    // Start and "Any status" are on the canvas, but they are no statuses.
    expect(canConnect(start, 'todo', 'start')).toBe('A move leads from one status to another.');
    expect(canConnect(start, 'start', 'todo')).toBe('A move leads from one status to another.');
  });
});

describe('choosing open or restricted', () => {
  it('starts a restricted workflow from a straight line when it has no moves', () => {
    const draft = chooseWorkflow(open, 'restricted');
    expect(moveIds(draft)).toEqual(['todo>doing', 'doing>review', 'review>done']);
    expect(draft.moves[0]).toEqual(move('todo', 'doing'));
    expect(straightLine([{ id: 'one' }])).toEqual([]);
    expect(straightLine([])).toEqual([]);
  });

  it('keeps the moves there are, both ways', () => {
    const off = chooseWorkflow(start, 'open');
    expect(off.moves).toBe(start.moves);
    expect(chooseWorkflow(off, 'restricted').moves).toBe(start.moves);
    expect(chooseWorkflow(start, 'restricted')).toBe(start);
  });
});

describe('warnings', () => {
  const said = (draft: Draft) => warningsFor(draft).map(({ text }) => text);

  it('say nothing about a straight line: new issues start in To do', () => {
    expect(warningsFor(start)).toEqual([]);
    expect(warningsFor(open)).toEqual([]);
  });

  it('name a status that nothing leads to, or out of', () => {
    expect(warningsFor(addStatus(start, testing))).toEqual([
      { statusId: 'new', text: 'Nothing leads to Testing.' },
      { statusId: 'new', text: 'Nothing leads out of Testing.' },
    ]);
    expect(said(removeMove(start, 'todo>doing'))).toEqual([
      'Nothing leads out of To do.',
      'Nothing leads to In progress.',
    ]);
  });

  it('say so when the status has no name yet', () => {
    expect(said(addStatus(start, { ...testing, name: ' ' }))).toContain(
      'Nothing leads to a status without a name.',
    );
  });

  it('count a move from any status as a way out of every other one', () => {
    expect(said({ ...start, moves: [move(null, 'review')] })).toEqual([
      'Nothing leads to In progress.',
      'Nothing leads out of In review.',
      'Nothing leads to Done.',
    ]);
  });
});

describe('problems with names', () => {
  it('finds empty ones, and both of two that are alike whatever the capitals', () => {
    expect(problemsFor(start)).toEqual([]);
    expect(problemsFor(renameStatus(start, 'doing', '  '))).toEqual([
      { statusId: 'doing', text: 'Enter a name.' },
    ]);
    expect(problemsFor(renameStatus(start, 'review', ' done '))).toEqual([
      { statusId: 'review', text: 'Two statuses are called done.' },
      { statusId: 'done', text: 'Two statuses are called Done.' },
    ]);
  });
});

describe('knowing whether there is something to save', () => {
  it('sees every kind of change', () => {
    expect(sameAs(start, draftOf(settings))).toBe(true);
    for (const draft of [
      chooseWorkflow(start, 'open'),
      renameStatus(start, 'doing', 'Doing'),
      setCategory(start, 'review', 'done'),
      placeStatuses(start, new Map([['doing', { x: 208, y: 0 }]])),
      addStatus(start, testing),
      removeStatus(start, 'review', 'doing'),
      removeMove(start, 'todo>doing'),
      putMove(start, 'todo>doing', move('todo', 'doing', { name: 'Start work' })),
      putMove(start, 'todo>doing', move('todo', 'doing', { requiredFields: ['points'] })),
    ]) {
      expect(sameAs(draft, start)).toBe(false);
    }
  });

  it('ignores what the server would not see', () => {
    const back = putMove(removeMove(start, 'todo>doing'), null, move('todo', 'doing'));
    expect(moveIds(back)).not.toEqual(moveIds(start));
    expect(sameAs(back, start)).toBe(true);
    expect(sameAs(renameStatus(start, 'doing', 'In progress '), start)).toBe(true);
    expect(sameAs(placeStatuses(start, new Map([['doing', { x: 200.3, y: 0 }]])), start)).toBe(
      true,
    );
    expect(sameAs({ ...start, settingsVersion: 5 }, start)).toBe(true);
  });
});

describe('undo and redo', () => {
  const named = (name: string) => renameStatus(start, 'doing', name);
  const nameIn = (draft: Draft) => statusIn(draft, 'doing').name;

  it('goes back and forward one step at a time, and stops at the ends', () => {
    const history = change(change(startHistory(start), named('A')), named('B'));
    const back = undo(history);
    expect(nameIn(back.now)).toBe('A');
    expect(undo(back).now).toBe(start);
    expect(undo(undo(undo(history))).now).toBe(start);
    expect(sameAs(undo(back).now, start)).toBe(true);
    expect(nameIn(redo(back).now)).toBe('B');
    expect(redo(redo(undo(back))).now).toBe(history.now);
    expect(redo(history)).toBe(history);
  });

  it('forgets what was undone once something else changes', () => {
    const history = change(undo(change(startHistory(start), named('A'))), named('B'));
    expect(history.future).toEqual([]);
    expect(nameIn(history.now)).toBe('B');
  });

  it('takes changes of one group as one step', () => {
    let history = startHistory(start);
    for (const name of ['D', 'Do', 'Doing']) history = change(history, named(name), 'name');
    expect(history.past).toHaveLength(1);
    expect(undo(history).now).toBe(start);
    // Another group, or none, is a step of its own.
    expect(change(history, named('Other'), 'drag').past).toHaveLength(2);
    expect(change(history, named('Other')).past).toHaveLength(2);
    expect(change(change(history, named('X')), named('Y')).past).toHaveLength(3);
  });

  it('starts a new step after an undo, also in the same group', () => {
    const typed = change(change(startHistory(start), named('A')), named('B'), 'name');
    const again = change(undo(typed), named('C'), 'name');
    expect(nameIn(undo(again).now)).toBe('A');
  });

  it('adds no step for a change that changes nothing', () => {
    const history = startHistory(start);
    expect(change(history, named('In progress'))).toBe(history);
  });

  it('remembers 100 steps', () => {
    let history = startHistory(start);
    for (let step = 1; step <= 130; step += 1) history = change(history, named(`Step ${step}`));
    expect(history.past).toHaveLength(100);
    expect(nameIn(history.past[0]!)).toBe('Step 30');
  });
});
