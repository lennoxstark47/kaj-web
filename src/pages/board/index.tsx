import clsx from 'clsx';
import { Check, Plus } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import {
  useBoard,
  useMoveIssue,
  type Card,
  type Column,
  type IssueType,
  type Project,
  type Sprint,
} from '../../api/queries';
import { Button } from '../../components/button';
import { useClaudeOnBoard } from '../../components/claude-news';
import { useCopy } from '../../components/copy';
import { ClaudeMark } from '../../components/identity';
import { Count, TypeIcon } from '../../components/issue';
import { LoadProblem } from '../../components/notes';
import { CompleteSprint } from '../../components/sprint-dialogs';
import { SprintStatus } from '../../components/sprint';
import { useCreateIssueDialog } from '../../layout/app-layout';
import { useTitle } from '../../use-title';
import { useCurrentProject } from '../project';
import { BoardCard, CardFace } from './card';
import { boardTypes, matches, useFilters } from './filters';
import { step } from './places';
import { Toolbar } from './toolbar';
import { DropLine, MovingArea, useMover, type Moving } from './use-mover';

const allTypes: IssueType[] = ['story', 'task', 'bug', 'epic', 'subtask'];

export function BoardPage() {
  const project = useCurrentProject();
  useTitle('Board', project.name);
  const { filters, set, active } = useFilters();
  const [moving, setMoving] = useState<Moving<Card> | null>(null);
  const move = useMoveIssue();
  const board = useBoard(
    filters.type.length > 0 ? filters.type : boardTypes,
    moving !== null || move.isPending,
  );
  useClaudeOnBoard(
    filters.type.join(),
    board.isPlaceholderData || board.isFetching ? undefined : board.data,
  );
  const columns = useMemo(
    () =>
      (board.data?.columns ?? []).map((column) => ({
        ...column,
        issues: column.issues.filter((card) => matches(card, filters)),
      })),
    [board.data, filters],
  );
  if (board.error && !board.data) {
    return <LoadProblem error={board.error} retry={() => void board.refetch()} />;
  }
  if (!board.data) return null;
  if (!board.data.hasIssues) return <EmptyBoard project={project} columns={columns} />;
  return (
    <div className="flex min-h-80 flex-1 flex-col gap-4 px-8 pt-4 pb-6">
      <Toolbar
        label="Search board"
        types={allTypes}
        project={project}
        cards={board.data.columns.flatMap((column) => column.issues)}
        filters={filters}
        set={set}
        active={active}
      >
        {board.data.sprint && <CurrentSprint sprint={board.data.sprint} project={project} />}
      </Toolbar>
      <Columns
        project={project}
        sprint={board.data.sprint}
        columns={columns}
        filtered={active}
        moving={moving}
        setMoving={setMoving}
        move={move}
        arrival={board.dataUpdatedAt}
      />
    </div>
  );
}

function CurrentSprint({ sprint, project }: { sprint: Sprint; project: Project }) {
  const [completing, setCompleting] = useState(false);
  return (
    <div className="ml-auto flex items-center gap-2">
      <SprintStatus sprint={sprint} />
      {project.permissions.includes('sprint.manage') && !project.archived && (
        <Button kind="secondary" onClick={() => setCompleting(true)}>
          Complete sprint
        </Button>
      )}
      {completing && <CompleteSprint sprint={sprint} onClose={() => setCompleting(false)} />}
    </div>
  );
}

function Columns({
  project,
  sprint,
  columns,
  filtered,
  moving,
  setMoving,
  move,
  arrival,
}: {
  project: Project;
  sprint: Sprint | null;
  columns: Column[];
  filtered: boolean;
  moving: Moving<Card> | null;
  setMoving: (moving: Moving<Card> | null) => void;
  move: ReturnType<typeof useMoveIssue>;
  arrival: number;
}) {
  const canMove = project.permissions.includes('issue.write');
  const createIssue = useCreateIssueDialog();
  const mover = useMover({
    lanes: columns,
    moving,
    setMoving,
    canMove,
    step,
    save: move.mutate,
    arrival,
  });
  const { root, pointing } = mover;
  const firstTodo = columns.find((column) => column.category === 'todo') ?? columns[0];
  return (
    <MovingArea
      mover={mover}
      overlay={
        pointing &&
        moving && (
          <div className="rotate-2 cursor-grabbing rounded-6 bg-bg-raised shadow-overlay">
            <CardFace card={moving.card} />
          </div>
        )
      }
    >
      <div
        ref={root}
        className={clsx(
          'flex min-h-0 flex-1 gap-3 overflow-x-auto',
          pointing && 'cursor-grabbing select-none',
        )}
      >
        {columns.map((column) => {
          const line = mover.lineIn(column.id);
          let position = 0;
          return (
            <section
              key={column.id}
              data-column={column.id}
              aria-label={column.name}
              className={clsx(
                'flex min-w-60 flex-1 basis-0 flex-col rounded-8 p-2',
                line !== null ? 'bg-brand-50 inset-ring-2 inset-ring-brand-600' : 'bg-bg-sunken',
              )}
            >
              <ColumnHeader column={column} />
              <div
                data-scroll
                className="-mx-2 -mb-2 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pb-2"
              >
                <ul aria-label={column.name} className="flex flex-col gap-2 pt-2">
                  {column.issues.map((card) => {
                    const isMoving = card.key === moving?.card.key;
                    const showLine = !isMoving && position === line;
                    if (!isMoving) position += 1;
                    return (
                      <Fragment key={card.key}>
                        {showLine && <DropLine />}
                        <BoardCard
                          card={card}
                          project={project}
                          statusId={column.id}
                          canMove={canMove}
                          state={mover.stateOf(card.key)}
                          onKeyDown={mover.onKeyDown}
                          onBlur={mover.onBlur}
                        />
                      </Fragment>
                    );
                  })}
                  {position === line && <DropLine />}
                </ul>
                {canMove && column.id === firstTodo?.id && (
                  <button
                    type="button"
                    onClick={() => createIssue(sprint ? { sprintId: sprint.id } : {})}
                    className="mt-2 flex w-full items-center gap-2 rounded-6 px-1 py-1.5 text-body-md-strong text-text-subtle hover:bg-bg-neutral"
                  >
                    <Plus size={16} aria-hidden />
                    Create issue
                  </button>
                )}
                {column.issues.length === 0 && filtered && (
                  <p className="px-1 py-1.5 text-body-sm text-text-subtlest">Nothing matches</p>
                )}
                {column.category === 'done' && !sprint && (
                  <p className="px-1 py-2 text-body-sm text-text-subtlest">
                    Finished in the last 14 days
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </MovingArea>
  );
}

function ColumnHeader({ column }: { column: Column }) {
  return (
    <div className="flex shrink-0 items-center gap-2 p-1">
      <h2 className="truncate text-body-sm-strong text-text-subtle">{column.name}</h2>
      <Count label={column.issues.length === 1 ? 'issue' : 'issues'}>{column.issues.length}</Count>
      {column.category === 'done' && <Check size={16} aria-hidden className="text-green-600" />}
    </div>
  );
}

function EmptyBoard({ project, columns }: { project: Project; columns: Column[] }) {
  const createIssue = useCreateIssueDialog();
  const copy = useCopy();
  const prompt = `Read brief.md and draft a backlog for ${project.name} in Kaj. Show me the list first.`;
  const canCreate = project.permissions.includes('issue.write');
  return (
    <div className="flex flex-col items-center gap-10 px-8 py-4">
      <div className="flex w-full gap-3 overflow-x-auto">
        {columns.map((column) => (
          <section
            key={column.id}
            aria-label={column.name}
            className="h-30 min-w-40 flex-1 rounded-8 bg-bg-sunken p-2"
          >
            <ColumnHeader column={column} />
          </section>
        ))}
      </div>
      <div className="flex w-full max-w-190 flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-title-md">
            {canCreate ? `Start the ${project.name} board` : 'No issues yet'}
          </h2>
          <p className="text-text-subtle">
            {canCreate
              ? 'Add the first issue. It will appear in the first column.'
              : `Issues will appear here once someone adds them to ${project.name}.`}
          </p>
        </div>
        {canCreate && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col items-start gap-3 rounded-8 bg-bg-raised p-5 shadow-raised">
              <TypeIcon type="story" />
              <h3 className="text-title-sm">Create an issue</h3>
              <p className="text-text-subtle">Write a title now and fill in the rest later.</p>
              <Button onClick={() => createIssue()}>Create issue</Button>
            </div>
            <div className="flex flex-col items-start gap-3 rounded-8 bg-bg-raised p-5 shadow-raised">
              <ClaudeMark size={16} named={false} />
              <h3 className="text-title-sm">Ask Claude to draft it</h3>
              <p className="flex-1 text-text-subtle">“{prompt}”</p>
              <Button kind="secondary" onClick={() => void copy(prompt, 'Prompt')}>
                Copy prompt
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
