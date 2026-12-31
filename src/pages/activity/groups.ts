import type { Change, Status } from '../../api/queries';
import { pullRequestIn, pullRequestVerbs, shortRepository } from '../../components/pull-request';
import { sayHours } from '../../duration';
import { weekName } from '../time/week';

/** Changes shown as one entry, newest first. */
export type Group<T extends Change = Change> = { id: string; at: string; changes: T[] };

/** Keeps the order things first appear in. Map.groupBy is too new for some browsers. */
export function groupBy<T>(items: T[], name: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(name(item));
    if (group) group.push(item);
    else groups.set(name(item), [item]);
  }
  return [...groups];
}

const gap = 5 * 60_000;
const day = (iso: string) => new Date(iso).toDateString();

/**
 * Claude often makes many changes in a row, so those through one token less than 5 minutes apart
 * become one entry. A person's change of several fields at once is one entry too.
 */
export function groupChanges<T extends Change>(changes: T[]): Group<T>[] {
  const groups: Group<T>[] = [];
  for (const change of changes) {
    const group = groups.at(-1);
    const next = group?.changes.at(-1);
    const together =
      next !== undefined &&
      next.by.id === change.by.id &&
      next.tokenId === change.tokenId &&
      next.throughGithub === change.throughGithub &&
      next.rule?.id === change.rule?.id &&
      (next.rule === null) === (change.rule === null) &&
      day(next.at) === day(change.at) &&
      (change.tokenId === null
        ? next.at === change.at &&
          (next.issue?.key === change.issue?.key || group!.changes.some(completes))
        : Date.parse(next.at) - Date.parse(change.at) < gap);
    if (together) group!.changes.push(change);
    else groups.push({ id: change.id, at: change.at, changes: [change] });
  }
  return groups;
}

const fieldNames: Record<string, string> = {
  title: 'title',
  description: 'description',
  type: 'type',
  priority: 'priority',
  points: 'story points',
  dueOn: 'due date',
  assignee: 'assignee',
  parent: 'parent',
  labels: 'labels',
  sprint: 'sprint',
  estimateMinutes: 'estimate',
  startsOn: 'start date',
  endsOn: 'end date',
  goal: 'goal',
};
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
const listed = (parts: string[]) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
type Named = { id: string; name: string } | null;

const completes = ({ action }: Change) => action === 'sprint.completed';
/** Leaves out issues that moved because their sprint was completed. The sprint's own line counts them. */
const withoutMoved = (changes: Change[]) => {
  const times = new Set(changes.filter(completes).map(({ at }) => at));
  return changes.filter(({ at, field }) => !(field === 'sprint' && times.has(at)));
};

/** The issue in a sentence, so the screen can make it a link. */
export type Words = (string | { issue: string })[];

/** What someone did, after their name: "moved MED-35 to In review". */
export function describeGroup({ changes: all }: Group): Words {
  const changes = withoutMoved(all);
  const [only] = changes;
  if (changes.length === 1 && only) return describeOne(only);
  const issuesWith = (test: (change: Change) => boolean) =>
    new Set(changes.filter(test).flatMap(({ issue }) => (issue ? [issue.key] : [])));
  const created = issuesWith((change) => change.action === 'issue.created');
  const updated = issuesWith(
    ({ action, issue }) => action === 'issue.updated' && !created.has(issue!.key),
  );
  const archived = issuesWith((change) => change.action === 'issue.archived');
  const restored = issuesWith((change) => change.action === 'issue.restored');
  const comments = changes.filter((change) => change.action === 'comment.added').length;
  const [key] = updated;
  const everywhere = new Set(changes.map(({ issue }) => issue?.key));
  if (key && everywhere.size === 1 && changes.every(({ action }) => action === 'issue.updated')) {
    if (changes[0]!.tokenId === null && !changes[0]!.rule) return ['updated ', { issue: key }];
  }
  const counted = new Set([
    'issue.created',
    'issue.updated',
    'issue.archived',
    'issue.restored',
    'comment.added',
  ]);
  const logged = issuesWith((change) => change.action === 'time.logged');
  const others = changes
    .filter((change) => !counted.has(change.action) && !change.action.startsWith('time.'))
    .map((change) => flat(describeOne(change)));
  const parts = [
    ...new Set(others),
    created.size > 0 && `created ${count(created.size, 'issue')}`,
    updated.size > 0 && `updated ${count(updated.size, 'issue')}`,
    logged.size > 0 && `logged time on ${count(logged.size, 'issue')}`,
    changes.some(({ action }) => /^time\.(changed|removed|restored)$/.test(action)) &&
      'corrected time',
    comments > 0 && (comments === 1 ? 'added a comment' : `added ${comments} comments`),
    archived.size > 0 && `archived ${count(archived.size, 'issue')}`,
    restored.size > 0 && `restored ${count(restored.size, 'issue')}`,
  ].filter((part) => typeof part === 'string');
  return [listed(parts)];
}

export const flat = (words: Words) =>
  words.map((word) => (typeof word === 'string' ? word : word.issue)).join('');

function describeOne({
  action,
  field,
  oldValue,
  newValue,
  by,
  issue,
  about,
  rule: itself,
}: Change): Words {
  if (issue) {
    const it = { issue: issue.key };
    if (action.startsWith('time.')) {
      const whose = about && about.id !== by.id ? ` for ${about.name}` : '';
      const minutes = ((newValue ?? oldValue) as { minutes?: number } | null)?.minutes ?? 0;
      if (action === 'time.logged') return [`logged ${sayHours(minutes)} on `, it];
      if (action === 'time.removed') return [`removed ${sayHours(minutes)} from `, it, whose];
      if (action === 'time.restored') return [`brought back ${sayHours(minutes)} on `, it, whose];
      return ['corrected time on ', it, whose];
    }
    if (action.startsWith('development.')) {
      const { repository, number } = pullRequestIn(newValue ?? oldValue);
      const to = { 'development.linked': 'to', 'development.unlinked': 'from' }[action] ?? 'for';
      const verb = pullRequestVerbs[action] ?? 'changed';
      return [`${verb} ${shortRepository(repository)} #${number} ${to} `, it];
    }
    if (action === 'issue.updated' && field === 'status') {
      return ['moved ', it, ` to ${(newValue as Status).name}`];
    }
    if (action === 'issue.updated' && field === 'assignee') {
      const to = newValue as Named;
      if (!to) return ['unassigned ', it];
      return to.id === by.id ? ['picked up ', it] : ['assigned ', it, ` to ${to.name}`];
    }
    if (action === 'issue.updated' && field === 'sprint') {
      return ['moved ', it, ` to ${(newValue as Named)?.name ?? 'the backlog'}`];
    }
    if (action === 'issue.updated') {
      return [`changed the ${fieldNames[field ?? ''] ?? 'details'} of `, it];
    }
    const verb = {
      'issue.created': 'created ',
      'issue.archived': 'archived ',
      'issue.restored': 'restored ',
      'comment.added': 'commented on ',
      'comment.edited': 'edited a comment on ',
      'comment.deleted': 'deleted a comment on ',
      'attachment.added': 'attached a file to ',
      'attachment.removed': 'deleted a file from ',
    }[action];
    return [verb ?? 'changed ', it];
  }
  if (action.startsWith('sprint.')) {
    const sprint = newValue as { name: string; moved?: number; movedTo?: Named };
    if (action === 'sprint.completed' && sprint.moved) {
      const to = sprint.movedTo?.name ?? 'the backlog';
      return [`completed ${sprint.name} and moved ${count(sprint.moved, 'issue')} to ${to}`];
    }
    if (action === 'sprint.updated' && field === 'name') {
      return [`renamed ${(oldValue as { name: string }).name} to ${sprint.name}`];
    }
    if (action === 'sprint.updated') {
      return [`changed the ${fieldNames[field ?? ''] ?? 'details'} of ${sprint.name}`];
    }
    const verb = { 'sprint.created': 'created', 'sprint.started': 'started' }[action];
    return [`${verb ?? 'completed'} ${sprint.name}`];
  }
  if (action.startsWith('timesheet.')) {
    const { week } = newValue as { week: string };
    const verb = action.slice('timesheet.'.length);
    const whose = about && about.id !== by.id ? `${about.name}’s week` : 'their week';
    return [`${verb === 'withdrawn' ? 'withdrew' : verb} ${whose}, ${weekName(week)}`];
  }
  if (action === 'development.repositories') {
    const { repositories } = newValue as { repositories: string[] };
    return [
      repositories.length === 0
        ? 'stopped using GitHub repositories'
        : `chose the GitHub ${repositories.length === 1 ? 'repository' : 'repositories'} ${listed(repositories.map(shortRepository))}`,
    ];
  }
  if (action === 'project.time_settings') {
    const on = newValue === true;
    if (field === 'timeShared') {
      return [on ? 'let everyone who can log time see new entries' : 'made time entries private'];
    }
    return [`turned timesheet approval ${on ? 'on' : 'off'}`];
  }
  if (action === 'project.ticket_check') {
    return [`turned the check of new issues ${newValue === true ? 'on' : 'off'}`];
  }
  if (action.startsWith('rule.')) {
    const rule = (newValue ?? oldValue) as { name: string; reason?: string } | null;
    const name = `the rule “${rule?.name ?? ''}”`;
    if (action === 'rule.paused') {
      // By the rule itself, or by someone whose change left it without its person or status.
      if (!itself) return [`made ${name} pause`];
      const why = rule?.reason === 'failures' ? ', because it was refused 10 times in a row' : '';
      return [`was paused${why}`];
    }
    const verb = {
      'rule.created': 'made ',
      'rule.turned_on': 'turned on ',
      'rule.turned_off': 'turned off ',
      'rule.removed': 'removed ',
    }[action];
    return [
      action === 'rule.reordered' ? 'changed the order of the rules' : (verb ?? 'changed ') + name,
    ];
  }
  const who = about?.name ?? 'someone';
  const said: Record<string, string> = {
    'project.created': 'created the project',
    'project.imported': 'imported the project from a file',
    'project.exported': 'exported the project',
    'project.renamed': 'renamed the project',
    'project.archived': 'archived the project',
    'project.restored': 'restored the project',
    'board.changed': 'changed the board',
    'workflow.changed': 'changed the workflow',
    'member.added': `added ${who}`,
    'member.role_changed': `changed the role of ${who}`,
    'member.removed': `removed ${who}`,
  };
  return [said[action] ?? 'changed the project'];
}

export type Row = {
  issue: NonNullable<Change['issue']>;
  /** Shown as badges when the status changed. */
  status: { from: Status; to: Status } | null;
  /** Anything else, in words. */
  note: string;
};

/** One row for each issue in a group, newest first, with everything that happened to it. */
export function rowsOf({ changes }: Group): Row[] {
  const byIssue = groupBy(
    changes.filter((change) => change.issue),
    (change) => change.issue!.key,
  );
  return byIssue.map(([, all]) => {
    const has = (action: string) => all.some((change) => change.action === action);
    const moves = all.filter((change) => change.field === 'status');
    const from = moves.at(-1)?.oldValue as Status | undefined;
    const to = moves[0]?.newValue as Status | undefined;
    const fields = new Set(
      all.flatMap(({ action, field }) =>
        action === 'issue.updated' && field && field !== 'status'
          ? [fieldNames[field] ?? field]
          : [],
      ),
    );
    const logged = all
      .filter((change) => change.action === 'time.logged')
      .reduce((sum, { newValue }) => sum + (newValue as { minutes: number }).minutes, 0);
    const corrected = all.some(({ action }) => /^time\.(changed|removed|restored)$/.test(action));
    const notes = [
      logged > 0 && `logged ${sayHours(logged)}`,
      corrected && 'corrected time',
      has('issue.created') && 'created',
      fields.size > 0 && !has('issue.created') && `changed ${listed([...fields].reverse())}`,
      has('comment.added') && 'commented',
      has('attachment.added') && 'attached a file',
      has('attachment.removed') && 'deleted a file',
      has('issue.archived') && 'archived',
      has('issue.restored') && 'restored',
    ].filter((note) => typeof note === 'string');
    const note = listed(notes);
    return {
      issue: all[0]!.issue!,
      status: from && to && from.id !== to.id ? { from, to } : null,
      note: note && note[0]!.toUpperCase() + note.slice(1),
    };
  });
}
