import clsx from 'clsx';
import { Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  useAddComment,
  useAddress,
  useDeleteComment,
  useEditComment,
  useIssueActivity,
  useMe,
  type Entry,
  type Issue,
  type Project,
} from '../../api/queries';
import type { Uploads } from '../../api/files';
import { Button, IconButton } from '../../components/button';
import { FormDialog } from '../../components/dialog';
import { useClaudeOnIssue } from '../../components/claude-news';
import { Avatar, ClaudeMark } from '../../components/identity';
import { Prose } from '../../components/markdown';
import { MarkdownField } from '../../components/markdown-field';
import { Menu, MenuItem } from '../../components/menu';
import { ErrorNote } from '../../components/notes';
import { GithubMark } from '../../components/pull-request';
import { MadeByRule, RuleMark } from '../../components/rule';
import { useToast } from '../../components/toast';
import { timeWithClock } from '../../time';
import { CatchUpPanel } from './catch-up';
import { describeChange, fromGithub, nameOf } from './change';

const views = [
  ['all', 'All'],
  ['comments', 'Comments'],
  ['history', 'History'],
] as const;

export function Activity({
  issue,
  project,
  uploads,
}: {
  issue: Issue;
  project: Project;
  uploads: Uploads;
}) {
  const [show, setShow] = useState<(typeof views)[number][0]>('all');
  const [limit, setLimit] = useState(50);
  const activity = useIssueActivity(show, limit);
  useClaudeOnIssue(issue.key, activity.isPlaceholderData ? undefined : activity.data?.entries);
  const [catchingUp, setCatchingUp] = useState(false);
  const catchUpButton = useRef<HTMLButtonElement>(null);
  const showEntry = useShowEntry(activity.isPlaceholderData ? undefined : activity.data?.entries);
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
        <Button
          ref={catchUpButton}
          kind="secondary"
          className="ml-auto"
          aria-expanded={catchingUp}
          onClick={() => setCatchingUp(!catchingUp)}
        >
          Catch me up
        </Button>
      </div>
      {catchingUp && (
        <CatchUpPanel
          issueKey={issue.key}
          onClose={() => {
            setCatchingUp(false);
            catchUpButton.current?.focus();
          }}
          onShow={(kind, id) =>
            showEntry(id, () => {
              setShow(kind);
              setLimit(500);
            })
          }
        />
      )}
      {canComment && <NewComment uploads={uploads} />}
      {activity.error && !activity.data && <ErrorNote>{activity.error.message}</ErrorNote>}
      <ol className="flex flex-col gap-4">
        {activity.data?.entries.map((entry) => (
          <li
            key={entry.id}
            id={entryId(entry.id)}
            tabIndex={-1}
            className="scroll-mt-4 rounded-6 focus:shadow-focus"
          >
            <EntryView entry={entry} projectKey={project.key} uploads={uploads} />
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

const entryId = (id: string) => `entry-${id}`;

/** Goes to a comment or a line of history, which may first have to be read from the server. */
function useShowEntry(entries: Entry[] | undefined) {
  const wanted = useRef<string | null>(null);
  const toast = useToast();
  const find = (id: string) => {
    const element = document.getElementById(entryId(id));
    element?.focus();
    return element !== null;
  };
  useEffect(() => {
    if (!wanted.current || !entries) return;
    if (!find(wanted.current)) toast({ title: 'It isn’t there any more' });
    wanted.current = null;
  }, [entries, toast]);
  return (id: string, readMore: () => void) => {
    if (find(id)) return;
    wanted.current = id;
    readMore();
  };
}

/** What stays in the field once a comment is saved: anything that was typed since. */
export const leftAfter = (saved: string, now: string) =>
  now.startsWith(saved) ? now.slice(saved.length).trimStart() : now;

function NewComment({ uploads }: { uploads: Uploads }) {
  const { data: me } = useMe();
  const [body, setBody] = useState('');
  const add = useAddComment();
  const send = () => {
    if (!body.trim() || add.isPending || uploads.underway) return;
    add.mutate(body, { onSuccess: () => setBody((now) => leftAfter(body, now)) });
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
        <MarkdownField
          brief
          label="Add a comment"
          value={body}
          onChange={setBody}
          onSubmit={send}
          upload={uploads.add}
        />
        {add.error && <ErrorNote>{add.error.message}</ErrorNote>}
        {body.trim() !== '' && (
          <Button type="submit" busy={add.isPending} disabled={uploads.underway}>
            Add comment
          </Button>
        )}
      </div>
    </form>
  );
}

function EntryView({
  entry,
  projectKey,
  uploads,
}: {
  entry: Entry;
  projectKey: string;
  uploads: Uploads;
}) {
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
          {entry.kind === 'comment' && entry.own && (
            <OwnComment comment={entry} uploads={uploads} />
          )}
        </div>
        {entry.kind === 'comment' ? <Prose>{entry.body}</Prose> : body}
      </div>
    </div>
  );
}

function OwnComment({
  comment,
  uploads,
}: {
  comment: Extract<Entry, { kind: 'comment' }>;
  uploads: Uploads;
}) {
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
  const save = () => {
    if (!edit.isPending && !uploads.underway)
      edit.mutate({ id: comment.id, body }, { onSuccess: close });
  };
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
          onSubmit={save}
          busy={edit.isPending}
          submitDisabled={uploads.underway}
          error={edit.error?.message}
        >
          <MarkdownField
            label="Comment"
            value={body}
            onChange={setBody}
            autoFocus
            onSubmit={save}
            upload={uploads.add}
          />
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
