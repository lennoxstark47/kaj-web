import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Entry, IssueType, Priority, Status } from '../../api/queries';
import { EpicLabel, issueTypes, priorities, StatusLabel } from '../../components/issue';
import { pullRequestIn, pullRequestVerbs, shortRepository } from '../../components/pull-request';
import { sayHours } from '../../duration';
import { calendarDateWithWeekday } from '../../time';

/* A line of history in words: who, what, and the old and new value. */

export const fromGithub = (entry: Entry) => entry.kind === 'change' && entry.throughGithub;
export const nameOf = (entry: Entry) => {
  if (fromGithub(entry)) return `GitHub, connected by ${entry.by.name},`;
  return (entry.throughClaude ? 'Claude for ' : '') + entry.by.name;
};

const fieldNames: Record<string, string> = {
  title: 'title',
  description: 'description',
  type: 'type',
  status: 'status',
  priority: 'priority',
  points: 'story points',
  dueOn: 'due date',
  assignee: 'assignee',
  parent: 'parent',
  labels: 'labels',
  sprint: 'sprint',
  estimateMinutes: 'estimate',
};
const actions: Record<string, string> = {
  'issue.created': 'created this issue',
  'issue.archived': 'archived this issue',
  'issue.restored': 'restored this issue',
  'comment.deleted': 'deleted a comment',
};

/** The address of a file says nothing to people. Its name stays. */
const withoutAddresses = (text: string | null) =>
  text?.replace(/(\[(?:\\.|[^\]\\\n])*\])\(kajfile:[^)\n]*\)/g, '$1');

/** A change in words, with the old and new value. */
export function describeChange({
  action,
  field,
  oldValue,
  newValue,
}: Pick<Extract<Entry, { kind: 'change' }>, 'action' | 'field' | 'oldValue' | 'newValue'>): {
  title: string;
  body: ReactNode;
} {
  if (action === 'issue.reordered') {
    const up = String(newValue) < String(oldValue);
    return { title: `moved it ${up ? 'higher' : 'lower'} in the list`, body: null };
  }
  if (action.startsWith('development.')) {
    const { repository, number, title } = pullRequestIn(newValue ?? oldValue);
    return {
      title: `${pullRequestVerbs[action] ?? 'changed'} a pull request`,
      body: (
        <span className="wrap-anywhere">
          {shortRepository(repository)} #{number} {title}
        </span>
      ),
    };
  }
  if (action.startsWith('attachment.')) {
    const file = (newValue ?? oldValue) as { name: string } | null;
    return {
      title: action === 'attachment.added' ? 'attached a file' : 'deleted a file',
      body: <span className="wrap-anywhere">{file?.name}</span>,
    };
  }
  if (action.startsWith('time.')) return describeTime(action, field, oldValue, newValue);
  if (!field) return { title: actions[action] ?? 'changed this issue', body: null };
  const title = `changed the ${fieldNames[field] ?? field}`;
  if (field === 'description') {
    return {
      title,
      body: (
        <details className="text-text-subtle">
          <summary className="w-fit cursor-pointer rounded-4">Show old and new</summary>
          <div className="grid gap-3 pt-2 sm:grid-cols-2">
            {[
              ['Old', oldValue],
              ['New', newValue],
            ].map(([name, text]) => (
              <div key={name as string} className="min-w-0 rounded-6 bg-bg-sunken p-3">
                <h3 className="text-body-sm-strong">{name as string}</h3>
                <p className="wrap-anywhere whitespace-pre-wrap">
                  {withoutAddresses(text as string) || 'None'}
                </p>
              </div>
            ))}
          </div>
        </details>
      ),
    };
  }
  return {
    title,
    body: (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Value field={field} value={oldValue} />
        <ArrowRight size={16} role="img" aria-label="to" className="shrink-0 text-text-subtle" />
        <Value field={field} value={newValue} />
      </div>
    ),
  };
}

type LoggedValue = { minutes: number; workedOn: string };
const dayAndHours = ({ minutes, workedOn }: LoggedValue) =>
  `${sayHours(minutes)} on ${calendarDateWithWeekday(workedOn)}`;

/** Only shown to people who may see the entry. The server leaves out the rest. */
function describeTime(
  action: string,
  field: string | null,
  oldValue: unknown,
  newValue: unknown,
): { title: string; body: ReactNode } {
  if (action !== 'time.changed') {
    const title =
      { 'time.logged': 'logged time', 'time.removed': 'removed time' }[action] ??
      'brought back time';
    const value = (newValue ?? oldValue) as LoggedValue | null;
    return { title, body: value && <span>{dayAndHours(value)}</span> };
  }
  const say = (value: unknown) => {
    const text = (value as { value: string | number } | null)?.value;
    if (typeof text === 'number') return sayHours(text);
    return field === 'workedOn' && text ? calendarDateWithWeekday(text) : text || 'None';
  };
  const what = { minutes: 'time', workedOn: 'day', note: 'note' }[field ?? ''] ?? 'details';
  return {
    title: `changed the ${what} of logged time`,
    body: (
      <div className="flex min-w-0 flex-wrap items-center gap-2 wrap-anywhere">
        <span>{say(oldValue)}</span>
        <ArrowRight size={16} role="img" aria-label="to" className="shrink-0 text-text-subtle" />
        <span>{say(newValue)}</span>
      </div>
    ),
  };
}

function Value({ field, value }: { field: string; value: unknown }) {
  if (field === 'sprint') {
    return <span>{(value as { name: string } | null)?.name ?? 'Backlog'}</span>;
  }
  if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) {
    return <span className="text-text-subtlest">None</span>;
  }
  if (field === 'status') return <StatusLabel status={value as Status} />;
  if (field === 'parent') {
    const { key, title } = value as { key: string; title: string };
    return <EpicLabel>{`${key} ${title}`}</EpicLabel>;
  }
  if (field === 'assignee') return <span>{(value as { name: string }).name}</span>;
  if (field === 'type') return <span>{issueTypes[value as IssueType]}</span>;
  if (field === 'priority') return <span>{priorities[value as Priority]}</span>;
  if (field === 'estimateMinutes') return <span>{sayHours(value as number)}</span>;
  if (field === 'dueOn') return <span>{calendarDateWithWeekday(value as string)}</span>;
  if (Array.isArray(value)) return <span className="wrap-anywhere">{value.join(', ')}</span>;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return <span className="wrap-anywhere">{value}</span>;
}
