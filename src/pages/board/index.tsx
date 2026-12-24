import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import clsx from 'clsx';
import { Check, Plus } from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  useBoard,
  useMe,
  useMoveIssue,
  useProjectMembers,
  type Card,
  type Column,
  type Project,
} from '../../api/queries';
import { Button } from '../../components/button';
import { useClaudeOnBoard } from '../../components/claude-news';
import { useCopy } from '../../components/copy';
import { FilterMenu } from '../../components/filter-menu';
import { Avatar, ClaudeMark, Unassigned } from '../../components/identity';
import { Count, issueTypes, TypeIcon } from '../../components/issue';
import { LoadProblem } from '../../components/notes';
import { Search } from '../../components/search';
import { useToast } from '../../components/toast';
import { useCreateIssueDialog } from '../../layout/app-layout';
import { useTitle } from '../../use-title';
import { useCurrentProject } from '../project';
import { BoardCard, CardFace } from './card';
import { boardTypes, matches, none, useFilters } from './filters';
import { describeSpot, othersIn, placeAt, sameSpot, spotOf, step, type Spot } from './places';
import { useSlide } from './use-slide';

type Moving = { card: Card; from: Spot; to: Spot | null; by: 'pointer' | 'keys' };

export function BoardPage() {
  const project = useCurrentProject();
  useTitle('Board', project.name);
  const { filters, set, active } = useFilters();
  const [moving, setMoving] = useState<Moving | null>(null);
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
        project={project}
        cards={board.data.columns.flatMap((column) => column.issues)}
        filters={filters}
        set={set}
        active={active}
      />
      <Columns
        project={project}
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

const count = (cards: Card[], test: (card: Card) => boolean) => cards.filter(test).length;

function Toolbar({
  project,
  cards,
  filters,
  set,
  active,
}: { project: Project; cards: Card[] } & ReturnType<typeof useFilters>) {
  const { data: me } = useMe();
  const { data: members = [] } = useProjectMembers();
  // Someone who left the project can still have issues here.
  const people = new Map(members.map(({ id, name }) => [id, name]));
  for (const { assignee } of cards) if (assignee) people.set(assignee.id, assignee.name);
  const faces = [...people].slice(0, 5);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <Search
        label="Search board"
        value={filters.search}
        onChange={(search) => set({ search })}
        className="w-50"
      />
      <FilterMenu
        label="Assignee"
        find="Find a person"
        chosen={filters.assignee}
        onChange={(assignee) => set({ assignee })}
        face={
          <span className="flex items-center">
            {faces.map(([id, name]) => (
              <span
                key={id}
                title={name}
                className="-mr-1 flex rounded-full border-2 border-bg-surface last:mr-0"
              >
                <Avatar id={id} name={name} />
              </span>
            ))}
            {people.size > faces.length && (
              <span className="pl-2 text-body-sm text-text-subtle">
                +{people.size - faces.length}
              </span>
            )}
          </span>
        }
        options={[
          ...[...people].map(([id, name]) => ({
            value: id,
            label: id === me?.id ? `${name} (you)` : name,
            mark: <Avatar id={id} name={name} />,
            count: count(cards, (card) => card.assignee?.id === id),
          })),
          {
            value: none,
            label: 'Unassigned',
            mark: <Unassigned />,
            count: count(cards, (card) => !card.assignee),
          },
        ]}
      />
      <FilterMenu
        label="Epic"
        {...(project.epics.length > 7 ? { find: 'Find an epic' } : {})}
        chosen={filters.epic}
        onChange={(epic) => set({ epic })}
        options={[
          ...project.epics.map(({ key, title }) => ({
            value: key,
            label: title,
            count: count(cards, (card) => card.parent?.key === key),
          })),
          { value: none, label: 'No epic', count: count(cards, (card) => !card.parent) },
        ]}
      />
      <FilterMenu
        label="Type"
        chosen={filters.type}
        onChange={(type) => set({ type: type as typeof filters.type })}
        options={(['story', 'task', 'bug', 'epic', 'subtask'] as const).map((type) => ({
          value: type,
          label: issueTypes[type],
          mark: <TypeIcon type={type} />,
        }))}
      />
      {active && (
        <Button kind="subtle" onClick={() => set({ search: '', assignee: [], epic: [], type: [] })}>
          Clear filters
        </Button>
      )}
    </div>
  );
}

const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

function Columns({
  project,
  columns,
  filtered,
  moving,
  setMoving,
  move,
  arrival,
}: {
  project: Project;
  columns: Column[];
  filtered: boolean;
  moving: Moving | null;
  setMoving: (moving: Moving | null) => void;
  move: ReturnType<typeof useMoveIssue>;
  arrival: number;
}) {
  const canMove = project.permissions.includes('issue.write');
  const createIssue = useCreateIssueDialog();
  const toast = useToast();
  const [said, setSaid] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const refocus = useRef<string | null>(null);
  const ownMove = useSlide(root, arrival);
  const firstTodo = columns.find((column) => column.category === 'todo') ?? columns[0];

  const drop = ({ card, from, to }: Moving) => {
    setMoving(null);
    const column = to && columns.find((item) => item.id === to.columnId);
    if (!column || sameSpot(from, to)) {
      setSaid(`${card.key} is back in ${describeSpot(columns, card.key, from)}.`);
      return;
    }
    setSaid(`Moved ${card.key} to ${describeSpot(columns, card.key, to)}.`);
    ownMove();
    move.mutate(
      {
        key: card.key,
        statusId: column.id,
        place: placeAt(othersIn(column, card.key), to.index),
      },
      {
        onError: (error) => {
          setSaid(`${card.key} didn't move. ${error.message}`);
          toast({ problem: true, title: `${card.key} didn't move`, detail: error.message });
        },
      },
    );
  };

  // By mouse and touch. The line follows the pointer, not the edge of the card.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const pointing = moving?.by === 'pointer';
  const follow = () => {
    if (moving?.by !== 'pointer') return;
    const to = spotUnder(root.current!, pointer.current);
    if (to ? !moving.to || !sameSpot(to, moving.to) : moving.to) setMoving({ ...moving, to });
  };
  const latest = useRef(follow);
  useLayoutEffect(() => {
    latest.current = follow;
  });
  useEffect(() => {
    const track = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
      latest.current();
    };
    window.addEventListener('pointermove', track);
    return () => window.removeEventListener('pointermove', track);
  }, []);
  const start = (key: string) => {
    const from = spotOf(columns, key);
    const card = columns.flatMap((column) => column.issues).find((item) => item.key === key);
    if (from && card) setMoving({ card, from, to: from, by: 'pointer' });
  };

  // By keyboard: Space picks up, arrows choose, Space drops and Escape cancels.
  const pressed = (event: KeyboardEvent, card: Card) => {
    if (!canMove) return;
    if (moving?.by !== 'keys') {
      if (event.key !== ' ' || moving) return;
      event.preventDefault();
      const from = spotOf(columns, card.key)!;
      setMoving({ card, from, to: from, by: 'keys' });
      setSaid(
        `Picked up ${card.key}. ${describeSpot(columns, card.key, from)}. Use the arrow keys to move it, Space to drop it, or Escape to cancel.`,
      );
      return;
    }
    if (event.key === 'Tab') return; // Leaving the card cancels, below.
    event.preventDefault();
    if (event.key === ' ' || event.key === 'Enter') {
      refocus.current = card.key;
      drop(moving);
    } else if (event.key === 'Escape') {
      drop({ ...moving, to: null });
    } else if (arrows.includes(event.key)) {
      const to = step(columns, card.key, moving.to!, event.key);
      setMoving({ ...moving, to });
      setSaid(`${describeSpot(columns, card.key, to)}.`);
    }
  };
  const blurred = () => {
    if (moving?.by === 'keys') drop({ ...moving, to: null });
  };
  const handlers = useRef({ pressed, blurred });
  useLayoutEffect(() => {
    handlers.current = { pressed, blurred };
  });
  // These never change, so moving one card doesn't draw every other card again.
  const onKeyDown = useCallback(
    (event: KeyboardEvent, card: Card) => handlers.current.pressed(event, card),
    [],
  );
  const onBlur = useCallback(() => handlers.current.blurred(), []);

  // A card that changed column is a new element, so focus follows it there.
  useEffect(() => {
    if (!refocus.current || moving) return;
    const link = root.current?.querySelector<HTMLElement>(`[data-issue="${refocus.current}"]`);
    refocus.current = null;
    link?.focus();
    link?.scrollIntoView({ block: 'nearest' });
  }, [columns, moving]);
  useEffect(() => {
    if (moving?.by === 'keys') {
      root.current?.querySelector('[data-line]')?.scrollIntoView({ block: 'nearest' });
    }
  }, [moving]);

  return (
    <DndContext
      sensors={sensors}
      accessibility={{
        // The board says each step itself, in words about statuses and positions.
        announcements: {
          onDragStart: () => undefined,
          onDragOver: () => undefined,
          onDragEnd: () => undefined,
          onDragCancel: () => undefined,
        },
        screenReaderInstructions: { draggable: '' },
      }}
      onDragStart={({ active }) => start(String(active.id))}
      onDragMove={follow}
      onDragEnd={() => moving && drop(moving)}
      onDragCancel={() => moving && drop({ ...moving, to: null })}
    >
      <p id="board-keys" className="sr-only">
        Press Space to pick up this card, then the arrow keys to move it. Press Space to drop it, or
        Escape to cancel.
      </p>
      <p role="status" aria-live="assertive" data-board-status className="sr-only">
        {said}
      </p>
      <div
        ref={root}
        className={clsx(
          'flex min-h-0 flex-1 gap-3 overflow-x-auto',
          pointing && 'cursor-grabbing select-none',
        )}
      >
        {columns.map((column) => {
          const target = moving?.to?.columnId === column.id ? moving.to : null;
          // Nothing to show while the card is over its own place.
          const line = target && !sameSpot(target, moving!.from) ? target.index : null;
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
                          state={!isMoving ? 'resting' : pointing ? 'dragged' : 'lifted'}
                          onKeyDown={onKeyDown}
                          onBlur={onBlur}
                        />
                      </Fragment>
                    );
                  })}
                  {position === line && <DropLine />}
                </ul>
                {canMove && column.id === firstTodo?.id && (
                  <button
                    type="button"
                    onClick={() => createIssue()}
                    className="mt-2 flex w-full items-center gap-2 rounded-6 px-1 py-1.5 text-body-md-strong text-text-subtle hover:bg-bg-neutral"
                  >
                    <Plus size={16} aria-hidden />
                    Create issue
                  </button>
                )}
                {column.issues.length === 0 && filtered && (
                  <p className="px-1 py-1.5 text-body-sm text-text-subtlest">Nothing matches</p>
                )}
                {column.category === 'done' && (
                  <p className="px-1 py-2 text-body-sm text-text-subtlest">
                    Finished in the last 14 days
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <DragOverlay dropAnimation={null}>
        {pointing && (
          <div className="rotate-2 cursor-grabbing rounded-6 bg-bg-raised shadow-overlay">
            <CardFace card={moving.card} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

const DropLine = () => (
  <li aria-hidden data-line className="h-[3px] shrink-0 rounded-full bg-brand-600" />
);

function ColumnHeader({ column }: { column: Column }) {
  return (
    <div className="flex shrink-0 items-center gap-2 p-1">
      <h2 className="truncate text-body-sm-strong text-text-subtle">{column.name}</h2>
      <Count label={column.issues.length === 1 ? 'issue' : 'issues'}>{column.issues.length}</Count>
      {column.category === 'done' && <Check size={16} aria-hidden className="text-green-600" />}
    </div>
  );
}

/** The column under the pointer, and how many of its cards are above it. */
function spotUnder(root: HTMLElement, { x, y }: { x: number; y: number }): Spot | null {
  for (const column of root.querySelectorAll<HTMLElement>('[data-column]')) {
    const box = column.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top - 40 || y > box.bottom + 40) continue;
    const cards = [...column.querySelectorAll('[data-card]')];
    const below = cards.findIndex((card) => {
      const { top, height } = card.getBoundingClientRect();
      return y < top + height / 2;
    });
    return { columnId: column.dataset.column!, index: below < 0 ? cards.length : below };
  }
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
