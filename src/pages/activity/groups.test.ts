import { describe, expect, it } from 'vitest';
import type { Change } from '../../api/queries';
import { describeGroup, flat, groupChanges, rowsOf } from './groups';

const priya = { id: 'p', name: 'Priya Sen' };
const todo = { id: '1', name: 'To do', category: 'todo' };
const doing = { id: '2', name: 'In progress', category: 'active' };
const review = { id: '3', name: 'In review', category: 'active' };
let ids = 0;
/** A change at a time of day, on MED-1 through no token unless told otherwise. */
const change = (time: string, more: Partial<Change> & { on?: string } = {}): Change => {
  const { on = 'MED-1', ...rest } = more;
  return {
    id: String((ids += 1)),
    at: new Date(`2026-12-24T${time}`).toISOString(),
    by: priya,
    throughClaude: Boolean(rest.tokenId),
    throughGithub: false,
    rule: null,
    tokenId: null,
    action: 'issue.updated',
    field: null,
    oldValue: null,
    newValue: null,
    issue: { key: on, type: 'task', title: `Title of ${on}` },
    about: null,
    ...rest,
  };
};
const moved = { field: 'status', oldValue: todo, newValue: doing };
const said = (changes: Change[]) =>
  groupChanges(changes).map((group) => flat(describeGroup(group)));

describe('grouping', () => {
  it("joins one Claude's changes less than 5 minutes apart", () => {
    const groups = groupChanges([
      change('10:09:59', { tokenId: 'a' }),
      change('10:05:00', { tokenId: 'a' }),
      change('10:00:01', { tokenId: 'a' }),
      change('09:55:01', { tokenId: 'a' }),
    ]);
    expect(groups.map((group) => group.changes.length)).toEqual([3, 1]);
  });

  it('keeps two tokens, and Claude and the person themselves, apart', () => {
    const groups = groupChanges([
      change('10:00:03', { tokenId: 'a' }),
      change('10:00:02', { tokenId: 'b' }),
      change('10:00:01'),
      change('10:00:00', { tokenId: 'a' }),
    ]);
    expect(groups).toHaveLength(4);
  });

  it('says that a sprint was completed once, with what moved', () => {
    const sprint = { id: 's6', name: 'Sprint 6' };
    const next = { id: 's7', name: 'Sprint 7' };
    const left = (tokenId: string | null) =>
      ['MED-2', 'MED-1'].map((on) =>
        change('10:00:00', { on, tokenId, field: 'sprint', oldValue: sprint, newValue: next }),
      );
    const done = (tokenId: string | null) =>
      change('10:00:00', {
        tokenId,
        action: 'sprint.completed',
        issue: null,
        newValue: { ...sprint, moved: 2, movedTo: next },
      });
    const words = 'completed Sprint 6 and moved 2 issues to Sprint 7';
    expect(said([done(null), ...left(null)])).toEqual([words]);
    expect(said([done('a'), ...left('a')])).toEqual([words]);
    // One issue on its own, and to the backlog.
    expect(said([left(null)[1]!])).toEqual(['moved MED-1 to Sprint 7']);
    expect(said([change('10:00:00', { field: 'sprint', oldValue: sprint })])).toEqual([
      'moved MED-1 to the backlog',
    ]);
  });

  it('joins what a person changed at once, and nothing else of theirs', () => {
    const groups = groupChanges([
      change('10:00:01', { field: 'title' }),
      change('10:00:01', { field: 'points' }),
      change('10:00:00', { field: 'points' }),
    ]);
    expect(groups.map((group) => group.changes.length)).toEqual([2, 1]);
  });
});

describe('sentences', () => {
  it('name the issue for a single change', () => {
    expect(
      said([
        change('10:06', { ...moved, newValue: review }),
        change('10:05', { field: 'assignee', newValue: priya }),
        change('10:04', { field: 'assignee', newValue: { id: 'x', name: 'Arif' } }),
        change('10:03', { field: 'assignee' }),
        change('10:02', { action: 'comment.added' }),
        change('10:01', { field: 'dueOn' }),
        change('10:00', { action: 'member.added', issue: null, about: priya }),
      ]),
    ).toEqual([
      'moved MED-1 to In review',
      'picked up MED-1',
      'assigned MED-1 to Arif',
      'unassigned MED-1',
      'commented on MED-1',
      'changed the due date of MED-1',
      'added Priya Sen',
    ]);
  });

  it('count what Claude did, and each new issue only once', () => {
    const claude = { tokenId: 'a' };
    expect(
      said([
        change('10:03', { ...claude, action: 'comment.added' }),
        change('10:02', { ...claude, ...moved }),
        change('10:02', { ...claude, field: 'points' }),
      ]),
    ).toEqual(['updated 1 issue and added a comment']);
    expect(
      said([
        change('10:03', { ...claude, ...moved, on: 'MED-2' }),
        change('10:02', { ...claude, action: 'issue.created', on: 'MED-2' }),
        change('10:01', { ...claude, action: 'issue.created', on: 'MED-1' }),
        change('10:00', { ...claude, action: 'project.created', issue: null }),
      ]),
    ).toEqual(['created the project and created 2 issues']);
  });

  it('name the issue when a person changed several fields', () => {
    expect(said([change('10:00', { field: 'title' }), change('10:00', moved)])).toEqual([
      'updated MED-1',
    ]);
  });
});

describe('rows', () => {
  it('join everything about one issue, from its first status to its last', () => {
    const [group] = groupChanges(
      [
        change('10:04', { action: 'comment.added' }),
        change('10:03', { field: 'status', oldValue: doing, newValue: review }),
        change('10:02', { ...moved }),
        change('10:01', { field: 'priority' }),
        change('10:00', { action: 'issue.created', on: 'MED-2' }),
      ].map((item) => ({ ...item, tokenId: 'a' })),
    );
    expect(rowsOf(group!)).toMatchObject([
      {
        issue: { key: 'MED-1' },
        status: { from: todo, to: review },
        note: 'Changed priority and commented',
      },
      { issue: { key: 'MED-2' }, status: null, note: 'Created' },
    ]);
  });

  it('show no status when it ended where it began', () => {
    const [group] = groupChanges(
      [
        change('10:01', { field: 'status', oldValue: doing, newValue: todo }),
        change('10:00', moved),
      ].map((item) => ({ ...item, tokenId: 'a' })),
    );
    expect(rowsOf(group!)[0]!.status).toBeNull();
  });
});

it('puts time and timesheets in words', () => {
  const arif = { id: 'a', name: 'Arif Hossain' };
  const logged = { minutes: 90, workedOn: '2026-12-24' };
  const say = (more: Partial<Change>) => said([change('10:00:00', more)])[0];
  expect(say({ action: 'time.logged', about: priya, newValue: logged })).toBe(
    'logged 1.5 h on MED-1',
  );
  expect(say({ action: 'time.removed', about: arif, oldValue: logged })).toBe(
    'removed 1.5 h from MED-1 for Arif Hossain',
  );
  expect(say({ action: 'time.changed', field: 'note', about: arif })).toBe(
    'corrected time on MED-1 for Arif Hossain',
  );
  const week = { issue: null, newValue: { week: '2026-12-14' } };
  expect(say({ ...week, action: 'timesheet.submitted', about: priya })).toBe(
    'submitted their week, 14 to 18 December',
  );
  expect(say({ ...week, action: 'timesheet.returned', about: arif })).toBe(
    'returned Arif Hossain’s week, 14 to 18 December',
  );
  expect(
    say({ issue: null, action: 'project.time_settings', field: 'approval', newValue: true }),
  ).toBe('turned timesheet approval on');
  // Several at once through Claude
  expect(
    said([
      change('10:00:02', { tokenId: 't', action: 'time.logged', newValue: logged }),
      change('10:00:01', { tokenId: 't', action: 'time.logged', on: 'MED-2', newValue: logged }),
    ]),
  ).toEqual(['logged time on 2 issues']);
});

it.each([
  ['board.changed', 'changed the board'],
  ['workflow.changed', 'changed the workflow'],
])('says what %s is about', (action, words) => {
  expect(said([change('10:00:00', { action, issue: null })])).toEqual([words]);
});

describe('GitHub', () => {
  const pullRequest = { repository: 'shebok-health/order-service', number: 218, title: 'Pick one' };
  const github = { throughGithub: true, newValue: { pullRequest } };

  it.each([
    ['development.linked', 'linked order-service #218 to MED-1'],
    ['development.merged', 'merged order-service #218 for MED-1'],
    ['development.closed', 'closed order-service #218 for MED-1'],
    ['development.reopened', 'reopened order-service #218 for MED-1'],
  ])('%s', (action, words) => {
    expect(said([change('10:00:00', { ...github, action })])).toEqual([words]);
  });

  it('says what was unlinked, from the old value', () => {
    const action = 'development.unlinked';
    expect(said([change('10:00:00', { action, oldValue: { pullRequest } })])).toEqual([
      'unlinked order-service #218 from MED-1',
    ]);
  });

  it('is never one entry with the person who connected it', () => {
    const at = '10:00:00';
    expect(
      groupChanges([
        change(at, { ...github, action: 'development.merged' }),
        change(at, { action: 'issue.updated', ...moved }),
      ]),
    ).toHaveLength(2);
  });

  it.each([
    [[], 'stopped using GitHub repositories'],
    [['shebok-health/web-shop'], 'chose the GitHub repository web-shop'],
    [
      ['shebok-health/order-service', 'shebok-health/web-shop'],
      'chose the GitHub repositories order-service and web-shop',
    ],
  ])('says which repositories a project uses now: %o', (repositories, words) => {
    const one = change('10:00:00', {
      action: 'development.repositories',
      issue: null,
      oldValue: { repositories: ['a/b'] },
      newValue: { repositories },
    });
    expect(said([one])).toEqual([words]);
  });
});

describe('rules', () => {
  const rule = { id: 'r', name: 'Merged means done' };

  it('keep apart from what their person did at the same moment', () => {
    const changes = [
      change('10:00', { ...moved, rule }),
      change('10:00', { action: 'comment.added', rule }),
      change('10:00', moved),
      change('10:00', { ...moved, rule: { id: null, name: null } }),
    ];
    const groups = groupChanges(changes);
    expect(groups.map((group) => group.changes.length)).toEqual([2, 1, 1]);
    expect(flat(describeGroup(groups[0]!))).toBe('updated 1 issue and added a comment');
    expect(rowsOf(groups[0]!)).toMatchObject([
      { status: { from: todo, to: doing }, note: 'Commented' },
    ]);
  });

  it('are named when someone makes, changes or pauses one', () => {
    const about = (action: string, more: Partial<Change> = {}) =>
      flat(
        describeGroup({
          id: 'g',
          at: '',
          changes: [
            change('10:00', { action, issue: null, newValue: { name: 'Merged' }, ...more }),
          ],
        }),
      );
    expect(about('rule.created')).toBe('made the rule “Merged”');
    expect(about('rule.turned_off')).toBe('turned off the rule “Merged”');
    expect(about('rule.removed', { newValue: null, oldValue: { name: 'Merged' } })).toBe(
      'removed the rule “Merged”',
    );
    expect(about('rule.reordered', { newValue: null })).toBe('changed the order of the rules');
    expect(about('rule.paused')).toBe('made the rule “Merged” pause');
    expect(about('rule.paused', { rule, newValue: { name: 'Merged', reason: 'failures' } })).toBe(
      'was paused, because it was refused 10 times in a row',
    );
  });
});
