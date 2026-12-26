import clsx from 'clsx';
import { ChevronRight, Ellipsis, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import {
  currentIssue,
  useAddress,
  useIssue,
  useProject,
  useSuggestions,
  useUpdateIssue,
  type Issue,
  type Project,
} from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { issuePath, useCopyLink } from '../../components/copy';
import { controlStyle } from '../../components/field';
import { Avatar, ClaudeMark, Mark, Unassigned } from '../../components/identity';
import { StatusLabel, TypeIcon } from '../../components/issue';
import { IssueMenuItems, useArchiveWithUndo } from '../../components/issue-menu';
import { Prose } from '../../components/markdown';
import { MarkdownField } from '../../components/markdown-field';
import { Menu } from '../../components/menu';
import { madeBy } from '../../components/rule';
import { ErrorNote, LoadProblem } from '../../components/notes';
import { BeforeYouStart } from '../../components/suggestion';
import { useCreateIssueDialog } from '../../layout/app-layout';
import { useTitle } from '../../use-title';
import { NotFound } from '../not-found';
import { Activity } from './activity';
import { Details } from './details';

export function IssuePage() {
  const { key, issue: issueKey } = useAddress();
  const issue = useIssue();
  const project = useProject();
  const error = issue.error ?? project.error;
  useTitle(issue.data && `${issue.data.key} ${issue.data.title}`);
  if ((error instanceof ApiError && error.status === 404) || !issueKey.startsWith(`${key}-`)) {
    return <NotFound what="issue" />;
  }
  if (error && !(issue.data && project.data)) {
    return (
      <LoadProblem
        error={error}
        retry={() => {
          void issue.refetch();
          void project.refetch();
        }}
      />
    );
  }
  if (!issue.data || !project.data) return null;
  // The key starts everything again for another issue, so nothing typed for one lands in the other.
  return <IssueView key={issue.data.key} issue={issue.data} project={project.data} />;
}

function IssueView({ issue, project }: { issue: Issue; project: Project }) {
  const { workspace } = useAddress();
  const canWrite =
    issue.permissions.includes('issue.write') && !issue.archived && !project.archived;
  const starting = issue.status.category === 'todo';
  const asks =
    canWrite &&
    issue.permissions.includes('suggestion.view') &&
    issue.type !== 'epic' &&
    (starting || (issue.status.category === 'active' && !issue.assignee));
  const { data: suggestions } = useSuggestions(
    project.key,
    asks ? { issue: issue.key } : null,
    issue.version,
  );
  return (
    <div className="flex flex-col gap-2 px-8 py-5">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-text-subtle [&_a]:rounded-4 [&_a:hover]:underline"
      >
        <Link to={`/w/${workspace}/projects`}>Projects</Link>
        <ChevronRight size={16} aria-hidden />
        <Mark id={project.key} name={project.name} size={16} />
        <Link to={`/w/${workspace}/${project.key}/board`}>{project.name}</Link>
        <ChevronRight size={16} aria-hidden />
        {issue.type === 'subtask' && issue.parent && (
          <>
            <TypeIcon type={issue.parent.type} named />
            <Link to={issuePath(workspace, issue.parent.key)} title={issue.parent.title}>
              {issue.parent.key}
            </Link>
            <ChevronRight size={16} aria-hidden />
          </>
        )}
        <TypeIcon type={issue.type} named />
        <span aria-current="page">{issue.key}</span>
      </nav>
      <Title issue={issue} canWrite={canWrite} />
      {issue.archived && <ArchivedNote issue={issue} />}
      <div className="flex flex-col gap-10 pt-2 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <Actions issue={issue} project={project} canWrite={canWrite} />
          <Description issue={issue} canWrite={canWrite} />
          {asks && starting && suggestions && suggestions.mistakes.length > 0 && (
            <BeforeYouStart data={suggestions} />
          )}
          <Children issue={issue} />
          <Activity issue={issue} project={project} />
        </div>
        <Details
          issue={issue}
          project={project}
          canWrite={canWrite}
          suggestions={asks ? suggestions : undefined}
        />
      </div>
    </div>
  );
}

function ArchivedNote({ issue }: { issue: Issue }) {
  const setArchived = useArchiveWithUndo();
  return (
    <div className="flex items-center gap-3 rounded-6 bg-bg-neutral px-3 py-2">
      <p className="flex-1">This issue is archived. It can't be changed until it is restored.</p>
      {issue.permissions.includes('issue.write') && (
        <Button kind="secondary" onClick={() => void setArchived(issue.key, false)}>
          Restore issue
        </Button>
      )}
    </div>
  );
}

function Title({ issue, canWrite }: { issue: Issue; canWrite: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const update = useUpdateIssue(issue.key);
  if (draft === null) {
    return (
      <h1 className="text-title-lg wrap-anywhere">
        {canWrite ? (
          <button
            type="button"
            title="Edit title"
            onClick={() => setDraft(issue.title)}
            className="-mx-1 rounded-4 px-1 text-left hover:bg-bg-hover"
          >
            {issue.title}
          </button>
        ) : (
          issue.title
        )}
      </h1>
    );
  }
  const save = () => {
    if (draft.trim() === issue.title) return setDraft(null);
    update.mutate({ title: draft }, { onSuccess: () => setDraft(null) });
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onKeyDown={(event) => event.key === 'Escape' && setDraft(null)}
    >
      <h1 className="sr-only">{issue.title}</h1>
      <div className="flex gap-2">
        <input
          autoFocus
          aria-label="Title"
          value={draft}
          maxLength={255}
          onChange={(event) => setDraft(event.target.value)}
          className={controlStyle}
        />
        <Button type="submit" busy={update.isPending} className="h-9">
          Save
        </Button>
        <Button kind="subtle" className="h-9" onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </div>
      {update.error && <ErrorNote>{update.error.message}</ErrorNote>}
      {update.error && currentIssue(update.error) && (
        <p className="text-text-subtle">Title now: {issue.title}</p>
      )}
    </form>
  );
}

function Actions({
  issue,
  project,
  canWrite,
}: {
  issue: Issue;
  project: Project;
  canWrite: boolean;
}) {
  const { workspace } = useAddress();
  const createIssue = useCreateIssueDialog();
  const copyLink = useCopyLink();
  const parent = { key: issue.key, title: issue.title };
  return (
    <div className="flex items-center gap-2">
      {canWrite && issue.type !== 'subtask' && (
        <Button
          kind="secondary"
          icon={Plus}
          onClick={() =>
            createIssue(issue.type === 'epic' ? { parent } : { type: 'subtask', parent })
          }
        >
          {issue.type === 'epic' ? 'Add issue' : 'Add subtask'}
        </Button>
      )}
      <Button kind="secondary" onClick={() => void copyLink(issuePath(workspace, issue.key))}>
        Copy link
      </Button>
      {canWrite && (
        <Menu
          className="w-62"
          label="Issue actions"
          trigger={<IconButton icon={Ellipsis} label="Issue actions" />}
        >
          <IssueMenuItems issue={issue} sprintId={issue.sprint?.id ?? null} project={project} />
        </Menu>
      )}
    </div>
  );
}

function Description({ issue, canWrite }: { issue: Issue; canWrite: boolean }) {
  const [editing, setEditing] = useState<{ draft: string; seen: string } | null>(null);
  const update = useUpdateIssue(issue.key);
  if (!editing) {
    return (
      <section aria-label="Description" className="flex flex-col items-start gap-2">
        <div className="flex w-full max-w-170 items-center gap-2">
          <h2 className="flex-1 text-title-sm">Description</h2>
          {canWrite && (
            <Button
              kind="subtle"
              aria-label="Edit description"
              onClick={() => setEditing({ draft: issue.description, seen: issue.description })}
            >
              Edit
            </Button>
          )}
        </div>
        {issue.description.trim() ? (
          <Prose className="w-full max-w-170">{issue.description}</Prose>
        ) : (
          <p className="text-text-subtlest">No description</p>
        )}
      </section>
    );
  }
  // Someone else saved a new description while this one was being written.
  const changed = issue.description !== editing.seen;
  const close = () => {
    update.reset();
    setEditing(null);
  };
  return (
    <form
      aria-label="Description"
      className="flex max-w-170 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!update.isPending) update.mutate({ description: editing.draft }, { onSuccess: close });
      }}
    >
      <MarkdownField
        label="Description"
        autoFocus
        tall
        value={editing.draft}
        onChange={(draft) => setEditing({ ...editing, draft })}
      />
      {changed ? (
        <div className="flex flex-col gap-2">
          <ErrorNote>
            {issue.key} changed while you were editing. Review the new version, then save again.
          </ErrorNote>
          <section
            aria-label="New version"
            className="flex max-h-80 flex-col gap-2 overflow-y-auto rounded-6 bg-bg-sunken p-3"
          >
            <h3 className="text-body-sm-strong text-text-subtle">
              New version, by {madeBy(issue.lastChange)}
            </h3>
            {issue.description.trim() ? (
              <Prose>{issue.description}</Prose>
            ) : (
              <p className="text-text-subtlest">No description</p>
            )}
          </section>
        </div>
      ) : (
        update.error && <ErrorNote>{update.error.message}</ErrorNote>
      )}
      <div className="flex gap-2">
        <Button type="submit" busy={update.isPending}>
          {changed ? 'Save my version' : 'Save'}
        </Button>
        <Button kind="subtle" onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const barTones = { done: 'bg-green-600', active: 'bg-blue-600', todo: 'bg-bg-neutral' };

/** The subtasks of an issue, or the issues in an epic. */
function Children({ issue }: { issue: Issue }) {
  const { workspace } = useAddress();
  const { children } = issue;
  if (children.length === 0) return null;
  const order = { done: 0, active: 1, todo: 2 };
  const byProgress = children
    .map((child) => child.status.category)
    .sort((a, b) => order[a] - order[b]);
  const done = byProgress.filter((category) => category === 'done').length;
  const heading = issue.type === 'epic' ? 'Issues in this epic' : 'Subtasks';
  return (
    <section aria-label={heading} className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <h2 className="flex-1 text-title-sm">{heading}</h2>
        <span aria-hidden className="flex h-1.5 w-40 gap-0.5 overflow-hidden rounded-full">
          {byProgress.map((category, index) => (
            <span key={index} className={clsx('min-w-0 flex-1', barTones[category])} />
          ))}
        </span>
        <span className="text-body-sm text-text-subtle tabular-nums">
          {done} of {children.length} done
        </span>
      </div>
      <ul className="overflow-hidden rounded-8 border border-line">
        {children.map((child) => (
          <li
            key={child.key}
            className="relative flex h-10 items-center gap-3 border-b border-line px-3 last:border-b-0 hover:bg-brand-50 has-focus-visible:shadow-[inset_0_0_0_2px_var(--color-brand-600)]"
          >
            <TypeIcon type={child.type} named />
            <span className="shrink-0 text-body-sm-strong text-text-subtlest">{child.key}</span>
            <Link
              to={issuePath(workspace, child.key)}
              title={child.title}
              className="min-w-0 flex-1 truncate after:absolute after:inset-0 focus-visible:shadow-none"
            >
              {child.title}
            </Link>
            {child.claude && (
              <span title={`Claude for ${child.claude.by}`} className="flex">
                <ClaudeMark size={20} />
              </span>
            )}
            <StatusLabel status={child.status} />
            <span title={child.assignee?.name ?? 'Unassigned'} className="flex">
              {child.assignee ? (
                <Avatar id={child.assignee.id} name={child.assignee.name} />
              ) : (
                <Unassigned />
              )}
              <span className="sr-only">{child.assignee?.name ?? 'Unassigned'}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
