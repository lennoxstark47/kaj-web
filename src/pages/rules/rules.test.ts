import { describe, expect, it } from 'vitest';
import type { NewRule, RuleChoices } from '../../api/queries';
import { actionKinds, bodyOf, conditionFields, draftOf, emptyDraft, missingIn } from './draft';
import { readyMade } from './ready-made';
import { sentenceOf } from './words';

const choices: RuleChoices = {
  statuses: [
    { id: 'todo', name: 'New', category: 'todo' },
    { id: 'doing', name: 'Doing', category: 'active' },
    { id: 'testing', name: 'Testing', category: 'active' },
    { id: 'done', name: 'Shipped', category: 'done' },
    { id: 'dropped', name: 'Dropped', category: 'done' },
  ],
  labels: [{ id: 'orders', name: 'Orders' }],
  epics: [{ id: 'epic', key: 'MED-1', title: 'Payments' }],
  people: [{ id: 'priya', name: 'Priya Sen' }],
  github: true,
};
const full = (rule: NewRule) => ({ ...rule, conditions: rule.conditions ?? [] });
const say = (rule: Partial<NewRule>) =>
  sentenceOf(
    full({
      name: 'x',
      trigger: { kind: 'comment' },
      actions: [{ kind: 'comment', body: 'x' }],
      ...rule,
    }) as Parameters<typeof sentenceOf>[0],
    choices,
  );

describe('a rule in words', () => {
  it('says when, if and then', () => {
    expect(
      say({
        trigger: { kind: 'pull_merged', branch: 'main', every: true },
        conditions: [{ field: 'type', is: 'is_not', value: 'epic' }],
        actions: [
          { kind: 'status', statusId: 'done' },
          { kind: 'comment', body: 'x' },
        ],
      }),
    ).toBe(
      'When every pull request is merged into main, if it isn’t an epic, move the issue to Shipped and add a comment',
    );
  });

  it.each<[NewRule['trigger'], string]>([
    [{ kind: 'created' }, 'When an issue is created'],
    [{ kind: 'status' }, 'When the status changes'],
    [{ kind: 'status', from: 'todo', to: 'doing' }, 'When the status changes from New to Doing'],
    [{ kind: 'status', to: 'gone' }, 'When the status changes to a removed status'],
    [{ kind: 'field', field: 'due' }, 'When the due date changes'],
    [{ kind: 'field', field: 'points' }, 'When the story points change'],
    [{ kind: 'subtasks' }, 'When all subtasks are finished'],
    [{ kind: 'pull_opened', branch: null }, 'When a pull request is opened'],
    [{ kind: 'pull_merged', every: false }, 'When a pull request is merged'],
    [{ kind: 'checks_failed' }, 'When checks fail on a pull request'],
  ])('%j', (trigger, words) => {
    expect(say({ trigger })).toBe(`${words}, add a comment`);
  });

  it.each<[NonNullable<NewRule['conditions']>[number], string]>([
    [{ field: 'type', is: 'is', value: 'bug' }, 'it is a bug'],
    [{ field: 'category', is: 'is_not', value: 'done' }, 'its kind of status isn’t Done'],
    [{ field: 'assignee', is: 'is', value: null }, 'nobody is assigned'],
    [{ field: 'assignee', is: 'is', value: 'gone' }, 'its assignee is someone who left'],
    [{ field: 'label', is: 'is_not', value: 'orders' }, 'it doesn’t have label “Orders”'],
    [{ field: 'epic', is: 'is', value: 'epic' }, 'it is in MED-1'],
    [{ field: 'sprint', is: 'is_not', value: 'active' }, 'it isn’t in the active sprint'],
  ])('%j', (condition, words) => {
    expect(say({ conditions: [condition] })).toBe(
      `When a comment is added, if ${words}, add a comment`,
    );
  });
});

describe('ready-made rules', () => {
  const statusesIn = (rule: NewRule) =>
    rule.actions.flatMap((action) => (action.kind === 'status' ? [action.statusId] : []));

  it('find statuses by kind and place, whatever they are called', () => {
    const all = readyMade(choices);
    expect(all.map(({ rule }) => statusesIn(rule))).toEqual([
      ['doing'],
      ['done'],
      ['testing'],
      [],
      ['doing'],
    ]);
    expect(all.map(({ needsGithub }) => needsGithub)).toEqual([true, true, false, false, true]);
  });

  it('send finished subtasks to a review, never to a status for work that failed', () => {
    const named = (...names: string[]) =>
      readyMade({
        ...choices,
        statuses: [
          { id: 'todo', name: 'To do', category: 'todo' },
          ...names.map((name) => ({ id: name, name, category: 'active' as const })),
          { id: 'done', name: 'Done', category: 'done' },
        ],
      }).find(({ rule }) => rule.trigger.kind === 'subtasks')?.name;
    expect(named('In progress', 'In review', 'QA-Failed')).toBe(
      'Subtasks finished means In review',
    );
    expect(named('Doing', 'Blocked', 'Code review', 'Failed')).toBe(
      'Subtasks finished means Code review',
    );
    expect(named('Doing', 'Testing', 'Failed')).toBe('Subtasks finished means Testing');
    expect(named('Doing')).toBeUndefined();
  });

  it('are filled in completely', () => {
    for (const { rule } of readyMade(choices)) {
      const draft = draftOf(rule);
      expect(missingIn(draft, choices)).toEqual({});
      expect(full(bodyOf(draft))).toMatchObject(full(rule));
    }
  });

  it('leave out what the project has no status for', () => {
    const statuses = choices.statuses.filter((status) => status.category !== 'active');
    expect(readyMade({ ...choices, statuses }).map(({ name }) => name)).toEqual([
      'Merged means Shipped',
      'Urgent bugs go in the sprint',
    ]);
  });
});

describe('a draft', () => {
  it('comes back as the same rule', () => {
    const rule: NewRule = {
      name: 'Everything',
      trigger: { kind: 'status', from: null, to: 'done' },
      conditions: [
        { field: 'assignee', is: 'is', value: null },
        { field: 'label', is: 'is_not', value: 'orders' },
      ],
      actions: [
        { kind: 'assign', to: 'reporter' },
        { kind: 'priority', priority: 'low' },
        { kind: 'add_label', labelId: 'orders' },
        { kind: 'sprint', to: 'backlog' },
        { kind: 'comment', body: 'Done: {issue}' },
      ],
    };
    expect(bodyOf(draftOf(rule))).toEqual(rule);
    const merged = { kind: 'pull_merged', branch: 'release/*', every: false } as const;
    expect(bodyOf(draftOf({ ...rule, trigger: merged })).trigger).toEqual(merged);
  });

  it('says what is missing', () => {
    expect(missingIn(emptyDraft(), choices)).toEqual({
      name: 'Enter a name',
      actions: 'Choose a value for every action, or remove it',
    });
    const gone = draftOf({
      name: 'x',
      trigger: { kind: 'created' },
      conditions: [{ field: 'status', is: 'is', value: 'gone' }],
      actions: [{ kind: 'comment', body: ' ' }],
    });
    expect(Object.keys(missingIn(gone, choices))).toEqual(['conditions', 'actions']);
  });

  it('offers every condition and action that the server knows', () => {
    expect(conditionFields).toHaveLength(8);
    expect(actionKinds).toHaveLength(7);
  });
});
