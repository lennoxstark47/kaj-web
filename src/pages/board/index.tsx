import clsx from 'clsx';
import { Check, Plus } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  useAddress,
  useBoard,
  useMoveIssue,
  type Card,
  type Column,
  type IssueType,
  type Project,
  type Sprint,
  type Status,
  type Board as BoardAnswer,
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
import { lanesOf, step, type BoardLane } from './places';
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
      {board.data.offBoard > 0 && (
        <OffBoard issues={board.data.offBoard} project={project} columns={board.data.columns} />
      )}
      <Columns
        project={project}
        sprint={board.data.sprint}
        columns={columns}
        filtered={active}
        moving={moving}
        setMoving={setMoving}
        move={move}
        arrival={board.dataUpdatedAt}
        workflow={board.data.workflow}
        moves={board.data.moves}
      />
    </div>
  );
}

/** Issues in statuses that no column shows. They are still in the backlog, lists and search. */
function OffBoard({
  issues,
  project,
  columns,
}: {
  issues: number;
  project: Project;
  columns: Column[];
}) {
  const { workspace } = useAddress();
  const onBoard = new Set(columns.flatMap((column) => column.statuses.map((status) => status.id)));
  const away = project.statuses.filter((status) => !onBoard.has(status.id));
  const search = new URLSearchParams(away.map((status) => ['status', status.name]));
  return (
    <p className="text-body-sm text-text-subtle">
      {issues === 1 ? '1 issue is' : `${issues} issues are`} in statuses that aren’t on this board.{' '}
      <Link
        to={`/w/${workspace}/${project.key}/issues?${search.toString()}`}
        className="rounded-4 text-brand-600 hover:underline"
      >
        View {issues === 1 ? 'it' : 'them'}
      </Link>
    </p>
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
  workflow,
  moves,
}: {
  project: Project;
  sprint: Sprint | null;
  columns: Column[];
  filtered: boolean;
  moving: Moving<Card> | null;
  setMoving: (moving: Moving<Card> | null) => void;
  move: ReturnType<typeof useMoveIssue>;
  arrival: number;
  workflow: BoardAnswer['workflow'];
  moves: BoardAnswer['moves'];
}) {
  const canMove = project.permissions.includes('issue.write');
  const createIssue = useCreateIssueDialog();
  // A lane is a status. A column with several shows one area for each while a card is moving.
  const lanes = useMemo(() => lanesOf(columns), [columns]);
  const mover = useMover({
    lanes,
    moving,
    setMoving,
    canMove,
    step,
    save: move.mutate,
    arrival,
  });
  const { root, pointing } = mover;
  const splitting = moving !== null;
  // Where the card being moved may land. Empty means anywhere, which is what an open workflow says.
  const reachable = useMemo(() => {
    if (!moving || workflow === 'open' || moving.card.statusId === undefined) return null;
    const from = moving.card.statusId;
    const row = moves.find((item) => item.fromStatusId === from);
    // Its own status counts, so putting it back where it came from isn't dimmed.
    return new Set([from, ...(row?.toStatusIds ?? [])]);
  }, [moving, moves, workflow]);
  const outOfReach = (statusIds: string[]) =>
    reachable !== null && !statusIds.some((id) => reachable.has(id));
  const firstTodo = columns.find((column) =>
    column.statuses.some((status) => status.category === 'todo'),
  );
  // Only where a column shows several statuses: elsewhere its header already says which one.
  const shared = useMemo(() => {
    const found = new Map<string, Status>();
    for (const column of columns) {
      if (column.statuses.length < 2) continue;
      for (const status of column.statuses) found.set(status.id, status);
    }
    return found;
  }, [columns]);
  const cardOf = (card: Card) => (
    <BoardCard
      key={card.key}
      card={card}
      project={project}
      canMove={canMove}
      state={mover.stateOf(card.key)}
      status={card.statusId === undefined ? undefined : shared.get(card.statusId)}
      onKeyDown={mover.onKeyDown}
      onBlur={mover.onBlur}
    />
  );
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
          const mine = lanes.filter((lane) => lane.columnId === column.id);
          const lit = splitting && mine.some((lane) => mover.lineIn(lane.id) !== null);
          const dim = outOfReach(column.statuses.map((status) => status.id));
          return (
            <section
              key={column.id}
              aria-label={column.name}
              className={clsx(
                'flex min-w-60 flex-1 basis-0 flex-col rounded-8 p-2',
                lit ? 'bg-brand-50' : 'bg-bg-sunken',
                // The workflow has no move that ends here, so the card can't be dropped.
                dim && 'opacity-40',
              )}
            >
              <ColumnHeader column={column} />
              <div
                data-scroll
                className="-mx-2 -mb-2 flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-2 pb-2"
              >
                {splitting ? (
                  // The areas share the column's free space, so a card dropped below the last one
                  // still lands in a status instead of nowhere.
                  <div className="flex flex-1 flex-col">
                    {mine.map((lane) => (
                      <StatusArea
                        key={lane.id}
                        lane={lane}
                        several={mine.length > 1}
                        dim={!dim && outOfReach([lane.id])}
                        line={mover.lineIn(lane.id)}
                        moving={moving}
                        cardOf={cardOf}
                      />
                    ))}
                  </div>
                ) : (
                  <ul aria-label={column.name} className="flex shrink-0 flex-col gap-2 pt-2">
                    {column.issues.map(cardOf)}
                  </ul>
                )}
                {canMove && column.id === firstTodo?.id && (
                  <button
                    type="button"
                    onClick={() => createIssue(sprint ? { sprintId: sprint.id } : {})}
                    className="mt-2 flex w-full shrink-0 items-center gap-2 rounded-6 px-1 py-1.5 text-body-md-strong text-text-subtle hover:bg-bg-neutral"
                  >
                    <Plus size={16} aria-hidden />
                    Create issue
                  </button>
                )}
                {column.issues.length === 0 && filtered && (
                  <p className="shrink-0 px-1 py-1.5 text-body-sm text-text-subtlest">
                    Nothing matches
                  </p>
                )}
                {isDone(column) && !sprint && (
                  <p className="shrink-0 px-1 py-2 text-body-sm text-text-subtlest">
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

const isDone = (column: Column) =>
  column.statuses.length > 0 && column.statuses.every((status) => status.category === 'done');

/** One status inside a column, while a card is being moved. The one it will land in is lit. */
function StatusArea({
  lane,
  several,
  dim,
  line,
  moving,
  cardOf,
}: {
  lane: BoardLane;
  several: boolean;
  /** The workflow allows no move into this status, while its column allows one into another. */
  dim: boolean;
  line: number | null;
  moving: Moving<Card> | null;
  cardOf: (card: Card) => React.ReactNode;
}) {
  // Where each card sits with the one being moved left out, so the line lands where it is shown.
  const rows = lane.issues.map((card, place) => ({
    card,
    isMoving: card.key === moving?.card.key,
    at: lane.issues.slice(0, place).filter((other) => other.key !== moving?.card.key).length,
  }));
  const resting = rows.filter((row) => !row.isMoving).length;
  return (
    <div
      data-column={lane.id}
      className={clsx(
        'mt-2 shrink-0 grow rounded-6',
        several && 'px-1 pb-1',
        line !== null && 'bg-brand-50 inset-ring-2 inset-ring-brand-600',
        dim && 'opacity-40',
      )}
    >
      {several && (
        <p
          aria-hidden
          className={clsx(
            'px-1 pt-1 pb-0.5 text-body-sm',
            line !== null ? 'text-brand-600' : 'text-text-subtlest',
          )}
        >
          {lane.statusName}
        </p>
      )}
      <ul aria-label={lane.name} className="flex min-h-5 flex-col gap-2">
        {rows.map(({ card, isMoving, at }) => (
          <Fragment key={card.key}>
            {!isMoving && at === line && <DropLine />}
            {cardOf(card)}
          </Fragment>
        ))}
        {resting === line && <DropLine />}
      </ul>
    </div>
  );
}

function ColumnHeader({ column }: { column: Column }) {
  const limit = limitWords(column);
  return (
    <div className="flex shrink-0 items-center gap-2 p-1">
      <h2 className="truncate text-body-sm-strong text-text-subtle">{column.name}</h2>
      <Count label={column.issues.length === 1 ? 'issue' : 'issues'}>{column.issues.length}</Count>
      {isDone(column) && <Check size={16} aria-hidden className="text-green-600" />}
      {limit && (
        <span className="ml-auto truncate text-body-sm text-text-subtle tabular-nums">{limit}</span>
      )}
    </div>
  );
}

/** A column outside its limits says so in words. The limit never stops a move. */
export function limitWords({ cards, minCards, maxCards }: Column) {
  const counted = `${cards} ${cards === 1 ? 'card' : 'cards'}`;
  if (maxCards !== null && cards > maxCards) return `${counted}, limit ${maxCards}`;
  if (minCards !== null && cards < minCards) return `${counted}, at least ${minCards}`;
  return null;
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
