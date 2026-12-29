import { useDraggable } from '@dnd-kit/core';
import clsx from 'clsx';
import { ChevronDown, Ellipsis, Lightbulb, List, Pencil, Plus } from 'lucide-react';
import { Fragment, memo, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  backlogId,
  useAddress,
  useBacklog,
  useMoveIssue,
  type IssueRow,
  type Project,
  type Section,
  type Status,
} from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { issuePath } from '../../components/copy';
import { Avatar, ClaudeMark, Unassigned } from '../../components/identity';
import { Count, ParentLabel, PriorityIcon, StatusLabel, TypeIcon } from '../../components/issue';
import { Menu, MenuItem } from '../../components/menu';
import { LoadProblem } from '../../components/notes';
import { count, sprintDates } from '../../components/sprint';
import { CompleteSprint, SprintForm, StartSprint } from '../../components/sprint-dialogs';
import { useCreateIssueDialog } from '../../layout/app-layout';
import { useTitle } from '../../use-title';
import { boardTypes, matches, useFilters } from '../board/filters';
import { stepInList } from '../board/places';
import { Toolbar } from '../board/toolbar';
import { DropLine, MovingArea, useMover, type Moving } from '../board/use-mover';
import { useCurrentProject } from '../project';
import { SuggestAssignees } from './suggest-assignees';

export function BacklogPage() {
  const project = useCurrentProject();
  useTitle('Backlog', project.name);
  const { filters, set, active } = useFilters();
  const [moving, setMoving] = useState<Moving<IssueRow> | null>(null);
  const move = useMoveIssue('backlog');
  const backlog = useBacklog(moving !== null || move.isPending);
  const [planning, setPlanning] = useState(false);
  const sections = useMemo(
    () =>
      (backlog.data?.columns ?? []).map((section) => ({
        ...section,
        issues: section.issues.filter((issue) => matches(issue, filters)),
      })),
    [backlog.data, filters],
  );
  const canMove = project.permissions.includes('issue.write') && !project.archived;
  const canManage = project.permissions.includes('sprint.manage') && !project.archived;
  const mover = useMover({
    lanes: sections,
    moving,
    setMoving,
    canMove,
    step: stepInList,
    save: move.mutate,
    arrival: backlog.dataUpdatedAt,
  });
  const { root, pointing } = mover;
  if (backlog.error && !backlog.data) {
    return <LoadProblem error={backlog.error} retry={() => void backlog.refetch()} />;
  }
  if (!backlog.data) return null;
  return (
    <div className="flex flex-col gap-4 px-8 pt-4 pb-8">
      <Toolbar
        label="Search backlog"
        project={project}
        cards={backlog.data.columns.flatMap((section) => section.issues)}
        types={boardTypes}
        filters={filters}
        set={set}
        active={active}
      >
        {canManage && (
          <Button kind="secondary" className="ml-auto" onClick={() => setPlanning(true)}>
            Create sprint
          </Button>
        )}
      </Toolbar>
      {planning && <SprintForm onClose={() => setPlanning(false)} />}
      <MovingArea
        mover={mover}
        overlay={
          pointing &&
          moving && (
            <div className="flex h-10 cursor-grabbing items-center gap-3 rounded-6 bg-bg-raised px-3 shadow-overlay">
              <RowFace issue={moving.card} />
            </div>
          )
        }
      >
        <div
          ref={root}
          className={clsx('flex flex-col gap-4', pointing && 'cursor-grabbing select-none')}
        >
          {sections.map((section) => (
            <SectionView
              key={section.id}
              section={section}
              project={project}
              filtered={active}
              canMove={canMove}
              canManage={canManage}
              mover={mover}
            />
          ))}
        </div>
      </MovingArea>
    </div>
  );
}

const tones = { todo: 'neutral', active: 'blue', done: 'green' } as const;
const categories: Record<Status['category'], string> = {
  todo: 'points to do',
  active: 'points in progress',
  done: 'points done',
};

/** "17 Dec to 31 Dec, 9 issues", "Not started, 3 issues", "5 issues". */
function describeSection({ sprint, total }: Section) {
  const planned = sprint?.state === 'planned' && 'Not started';
  return [planned, sprint && sprintDates(sprint), count(total, 'issue')].filter(Boolean).join(', ');
}

function SectionView({
  section,
  project,
  filtered,
  canMove,
  canManage,
  mover,
}: {
  section: Section;
  project: Project;
  filtered: boolean;
  canMove: boolean;
  canManage: boolean;
  mover: ReturnType<typeof useMover<IssueRow>>;
}) {
  const { workspace } = useAddress();
  const navigate = useNavigate();
  const createIssue = useCreateIssueDialog();
  const [open, setOpen] = useState(true);
  const [doing, setDoing] = useState<'start' | 'complete' | 'edit' | 'suggest' | null>(null);
  const { sprint } = section;
  const canSuggest =
    canMove &&
    project.permissions.includes('suggestion.view') &&
    section.issues.some(({ assignee, status }) => !assignee && status.category !== 'done');
  const line = mover.lineIn(section.id);
  const close = () => setDoing(null);
  // The line counts issues without the one being moved.
  const others = section.issues.filter(({ key }) => mover.stateOf(key) === 'resting');
  return (
    <section
      data-column={section.id}
      aria-label={section.name}
      className={clsx(
        'flex flex-col gap-2 rounded-8 p-2',
        line !== null ? 'bg-brand-50 inset-ring-2 inset-ring-brand-600' : 'bg-bg-sunken',
      )}
    >
      <div className="flex min-h-8 items-center gap-2 px-1">
        <h2 className="flex min-w-0 text-body-md-strong">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex min-w-0 items-center gap-2 rounded-4"
          >
            <ChevronDown
              size={16}
              aria-hidden
              className={clsx('shrink-0 text-text-subtle', !open && '-rotate-90')}
            />
            <span className="truncate">{section.name}</span>
          </button>
        </h2>
        <p className="min-w-0 flex-1 truncate text-body-sm text-text-subtle">
          {describeSection(section)}
        </p>
        {section.points
          .filter(({ points }) => points > 0)
          .map(({ category, points }) => (
            <span key={category} title={`${points} ${categories[category]}`} className="flex">
              <Count tone={tones[category]} label={categories[category]}>
                {points}
              </Count>
            </span>
          ))}
        {canSuggest && !sprint && (
          <Button kind="secondary" onClick={() => setDoing('suggest')}>
            Suggest assignees
          </Button>
        )}
        {canManage && sprint?.state === 'active' && (
          <Button kind="secondary" onClick={() => setDoing('complete')}>
            Complete sprint
          </Button>
        )}
        {canManage && sprint?.state === 'planned' && (
          <Button onClick={() => setDoing('start')}>Start sprint</Button>
        )}
        <Menu
          align="end"
          label={`Actions for ${section.name}`}
          trigger={<IconButton icon={Ellipsis} label={`Actions for ${section.name}`} />}
        >
          {canManage && sprint && (
            <MenuItem icon={Pencil} onSelect={() => setDoing('edit')}>
              Edit sprint
            </MenuItem>
          )}
          {canSuggest && sprint && (
            <MenuItem icon={Lightbulb} onSelect={() => setDoing('suggest')}>
              Suggest assignees
            </MenuItem>
          )}
          <MenuItem
            icon={List}
            onSelect={() =>
              void navigate(
                `/w/${workspace}/${project.key}/issues?${new URLSearchParams({ sprint: sprint?.name ?? backlogId }).toString()}`,
              )
            }
          >
            Show in Issues
          </MenuItem>
        </Menu>
      </div>
      {sprint?.goal && (
        <p className="px-7 text-body-sm wrap-anywhere text-text-subtle">{sprint.goal}</p>
      )}
      {open && (
        <>
          {section.issues.length === 0 && line === null ? (
            <p className="rounded-6 border border-dashed border-line-medium px-3 py-2.5 text-body-sm text-text-subtle">
              {filtered
                ? 'Nothing matches'
                : sprint
                  ? `No issues yet.${canMove ? ' Drag them here from the backlog.' : ''}`
                  : 'The backlog is empty.'}
            </p>
          ) : (
            <ul
              aria-label={`Issues in ${section.name}`}
              className="flex flex-col rounded-6 bg-bg-raised shadow-raised"
            >
              {section.issues.map((issue) => {
                const state = mover.stateOf(issue.key);
                const showLine = line !== null && others[line]?.key === issue.key;
                return (
                  <Fragment key={issue.key}>
                    {showLine && <DropLine />}
                    <Row
                      issue={issue}
                      canMove={canMove}
                      state={state}
                      onKeyDown={mover.onKeyDown}
                      onBlur={mover.onBlur}
                    />
                  </Fragment>
                );
              })}
              {line === others.length && <DropLine />}
            </ul>
          )}
          {!filtered && section.issues.length < section.total && (
            <p className="px-1 text-body-sm text-text-subtle">
              The first {section.issues.length} are shown here. Issues has all of them.
            </p>
          )}
          {canMove && (
            <button
              type="button"
              onClick={() => createIssue(sprint ? { sprintId: sprint.id } : {})}
              className="flex h-7 items-center gap-2 rounded-6 px-1 text-body-md-strong text-text-subtle hover:bg-bg-neutral"
            >
              <Plus size={16} aria-hidden />
              Create issue
              <span className="sr-only"> in {section.name}</span>
            </button>
          )}
        </>
      )}
      {doing === 'suggest' && (
        <SuggestAssignees list={section.name} sprintId={sprint?.id ?? null} onClose={close} />
      )}
      {sprint && doing === 'edit' && <SprintForm sprint={sprint} onClose={close} />}
      {sprint && doing === 'start' && <StartSprint sprint={sprint} onClose={close} />}
      {sprint && doing === 'complete' && <CompleteSprint sprint={sprint} onClose={close} />}
    </section>
  );
}

type RowProps = {
  issue: IssueRow;
  canMove: boolean;
  /** "lifted" while its place is being chosen from the keyboard. */
  state: 'resting' | 'dragged' | 'lifted';
  onKeyDown: (event: KeyboardEvent, issue: IssueRow) => void;
  onBlur: () => void;
};

const Row = memo(function Row({ issue, canMove, state, onKeyDown, onBlur }: RowProps) {
  const { workspace } = useAddress();
  const { setNodeRef, listeners } = useDraggable({ id: issue.key, disabled: !canMove });
  if (state === 'dragged') {
    return (
      <li
        data-dragged
        className="h-10 rounded-6 border border-dashed border-line-strong bg-bg-neutral"
      />
    );
  }
  return (
    <li
      ref={setNodeRef}
      data-card={issue.key}
      {...listeners}
      className={clsx(
        'relative flex h-10 items-center gap-3 border-b border-line px-3 text-left first:rounded-t-6 last:rounded-b-6 last:border-b-0 has-[a:focus-visible]:shadow-[inset_0_0_0_2px_var(--color-brand-600)]',
        state === 'lifted' ? 'z-10 rounded-6 bg-bg-raised shadow-overlay' : 'hover:bg-brand-50',
      )}
    >
      <RowFace
        issue={issue}
        title={
          <Link
            to={issuePath(workspace, issue.key)}
            title={issue.title}
            draggable={false}
            data-issue={issue.key}
            onKeyDown={(event) => onKeyDown(event, issue)}
            onBlur={onBlur}
            {...(canMove ? { 'aria-describedby': 'board-keys' } : {})}
            className="block truncate after:absolute after:inset-0 focus-visible:shadow-none"
          >
            {issue.title}
          </Link>
        }
      />
    </li>
  );
});

function RowFace({ issue, title }: { issue: IssueRow; title?: ReactNode }) {
  const { assignee, points } = issue;
  return (
    <>
      <TypeIcon type={issue.type} named />
      <span className="w-13 shrink-0 text-body-sm-strong whitespace-nowrap text-text-subtlest">
        {issue.key}
      </span>
      <div className="min-w-0 flex-1 truncate">{title ?? issue.title}</div>
      {issue.claude && <ClaudeMark size={20} />}
      <span className="hidden w-23 shrink-0 lg:flex">
        <ParentLabel parent={issue.parent} />
      </span>
      <span className="flex w-21 shrink-0">
        <StatusLabel status={issue.status} />
      </span>
      <span className="flex w-7 shrink-0 justify-end">
        {points !== null && <Count label={points === 1 ? 'point' : 'points'}>{points}</Count>}
      </span>
      <PriorityIcon priority={issue.priority} named />
      <span title={assignee?.name ?? 'Unassigned'} className="flex shrink-0">
        {assignee ? <Avatar id={assignee.id} name={assignee.name} /> : <Unassigned />}
        <span className="sr-only">{assignee?.name ?? 'Unassigned'}</span>
      </span>
    </>
  );
}
