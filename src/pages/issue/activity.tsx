import clsx from 'clsx';
import { ArrowRight, Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  useAddComment,
  useAddress,
  useDeleteComment,
  useEditComment,
  useIssueActivity,
  useMe,
  type Entry,
  type Issue,
  type IssueType,
  type Priority,
  type Project,
  type Status,
} from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { FormDialog } from '../../components/dialog';
import { controlStyle } from '../../components/field';
import { useClaudeOnIssue } from '../../components/claude-news';
import { Avatar, ClaudeMark } from '../../components/identity';
import { EpicLabel, issueTypes, priorities, StatusLabel } from '../../components/issue';
import { Prose } from '../../components/markdown';
import { MarkdownField } from '../../components/markdown-field';
import { Menu, MenuItem } from '../../components/menu';
import { ErrorNote } from '../../components/notes';
import {
  GithubMark,
  pullRequestIn,
  pullRequestVerbs,
  shortRepository,
} from '../../components/pull-request';
import { MadeByRule, RuleMark } from '../../components/rule';
import { useToast } from '../../components/toast';
import { sayHours } from '../../duration';
import { calendarDateWithWeekday, timeWithClock } from '../../time';

const views = [
  ['all', 'All'],
  ['comments', 'Comments'],
  ['history', 'History'],
] as const;

export function Activity({ issue, project }: { issue: Issue; project: Project }) {
  const [show, setShow] = useState<(typeof views)[number][0]>('all');
  const [limit, setLimit] = useState(50);
  const activity = useIssueActivity(show, limit);
  useClaudeOnIssue(issue.key, activity.isPlaceholderData ? undefined : activity.data?.entries);
  const canComment =
    issue.permissions.includes('comment.create') && !issue.archived && !project.archived;
  return (
    <section aria-label="Activity" className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h2 className="pr-2 text-title-sm">Activity</h2>
        {views.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={show === value}
            onClick={() => setShow(value)}
            className={clsx(
              'rounded-4 border px-3 py-[3px] text-body-sm-strong',
              show === value
                ? 'border-transparent bg-brand-100 text-brand-700'
                : 'border-line text-text-subtle hover:bg-bg-hover',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {canComment && <NewComment />}
      {activity.error && !activity.data && <ErrorNote>{activity.error.message}</ErrorNote>}
      <ol className="flex flex-col gap-4">
        {activity.data?.entries.map((entry) => (
          <li key={entry.id}>
            <EntryView entry={entry} projectKey={project.key} />
          </li>
        ))}
      </ol>
      {activity.data?.entries.length === 0 && (
        <p className="text-text-subtlest">
          {show === 'comments' ? 'No comments yet' : 'Nothing here yet'}
        </p>
      )}
      {activity.data?.more && limit < 500 && (
        <Button
          kind="secondary"
          className="self-start"
          onClick={() => setLimit(Math.min(500, limit * 3))}
        >
          Show older
        </Button>
      )}
    </section>
  );
}

function NewComment() {
  const { data: me } = useMe();
  const [body, setBody] = useState('');
  const add = useAddComment();
  const send = () => {
    if (body.trim() && !add.isPending) add.mutate(body, { onSuccess: () => setBody('') });
  };
  return (
    <form
      className="flex items-start gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <span className="pt-1">{me && <Avatar id={me.id} name={me.name} size={32} />}</span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <textarea
          rows={1}
          aria-label="Add a comment"
          placeholder="Add a comment"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) send();
          }}
          className={clsx(
            controlStyle,
            'field-sizing-content h-auto max-h-80 min-h-10 resize-none py-[9px]',
          )}
        />
        {add.error && <ErrorNote>{add.error.message}</ErrorNote>}
        {body.trim() !== '' && (
          <Button type="submit" busy={add.isPending}>
            Add comment
          </Button>
        )}
      </div>
    </form>
  );
}

const fromGithub = (entry: Entry) => entry.kind === 'change' && entry.throughGithub;
const nameOf = (entry: Entry) => {
  if (fromGithub(entry)) return `GitHub, connected by ${entry.by.name},`;
  return (entry.throughClaude ? 'Claude for ' : '') + entry.by.name;
};

function EntryView({ entry, projectKey }: { entry: Entry; projectKey: string }) {
  const { workspace } = useAddress();
  const { title, body } =
    entry.kind === 'comment' ? { title: '', body: null } : describeChange(entry);
  return (
    <div className="flex items-start gap-3">
      {entry.rule ? (
        <RuleMark />
      ) : fromGithub(entry) ? (
        <GithubMark />
      ) : entry.throughClaude ? (
        <ClaudeMark size={32} />
      ) : (
        <Avatar id={entry.by.id} name={entry.by.name} size={32} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1.5">
        <div className="flex items-center gap-2">
          <span className="text-body-md-strong">
            {entry.rule ? (
              <MadeByRule
                rule={entry.rule}
                by={entry.by}
                workspace={workspace}
                projectKey={projectKey}
              />
            ) : (
              nameOf(entry)
            )}{' '}
            {title || (entry.rule && 'commented')}
          </span>
          <time dateTime={entry.at} className="shrink-0 text-body-sm text-text-subtle">
            {timeWithClock(entry.at)}
            {entry.kind === 'comment' && entry.editedAt && ', edited'}
          </time>
          {entry.kind === 'comment' && entry.own && <OwnComment comment={entry} />}
        </div>
        {entry.kind === 'comment' ? <Prose>{entry.body}</Prose> : body}
      </div>
    </div>
  );
}

function OwnComment({ comment }: { comment: Extract<Entry, { kind: 'comment' }> }) {
  const [doing, setDoing] = useState<'edit' | 'delete' | null>(null);
  const [body, setBody] = useState(comment.body);
  const edit = useEditComment();
  const remove = useDeleteComment();
  const toast = useToast();
  const open = (what: 'edit' | 'delete') => {
    setBody(comment.body);
    edit.reset();
    remove.reset();
    setDoing(what);
  };
  const close = () => setDoing(null);
  return (
    <>
      <Menu
        label="Comment actions"
        trigger={<IconButton icon={Ellipsis} label="Comment actions" className="-my-1 size-7!" />}
      >
        <MenuItem icon={Pencil} onSelect={() => open('edit')}>
          Edit comment
        </MenuItem>
        <MenuItem icon={Trash2} onSelect={() => open('delete')}>
          Delete comment
        </MenuItem>
      </Menu>
      {doing === 'edit' && (
        <FormDialog
          open
          width="wide"
          dirty={body !== comment.body}
          title="Edit comment"
          submitLabel="Save comment"
          onClose={close}
          onSubmit={() => edit.mutate({ id: comment.id, body }, { onSuccess: close })}
          busy={edit.isPending}
          error={edit.error?.message}
        >
          <MarkdownField label="Comment" value={body} onChange={setBody} autoFocus />
        </FormDialog>
      )}
      {doing === 'delete' && (
        <FormDialog
          open
          title="Delete comment"
          description="Nobody will be able to read it. The history will say that you deleted a comment."
          submitLabel="Delete comment"
          onClose={close}
          onSubmit={() =>
            remove.mutate(comment.id, {
              onSuccess: () => {
                close();
                toast({ title: 'Comment deleted' });
              },
            })
          }
          busy={remove.isPending}
          error={remove.error?.message}
        />
      )}
    </>
  );
}

const fieldNames: Record<string, string> = {
  title: 'title',
  description: 'description',
  type: 'type',
  status: 'status',
  priority: 'priority',
  points: 'points',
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

/** A change in words, with the old and new value. */
function describeChange({
  action,
  field,
  oldValue,
  newValue,
}: Extract<Entry, { kind: 'change' }>): { title: string; body: ReactNode } {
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
                <p className="wrap-anywhere whitespace-pre-wrap">{(text as string) || 'None'}</p>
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
