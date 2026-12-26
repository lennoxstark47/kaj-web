import {
  DndContext,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import clsx from 'clsx';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Columns3,
  Ellipsis,
  Pencil,
  Plus,
  Ruler,
  Tag,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  useBoardSettings,
  useSaveBoardSettings,
  type BoardSettings,
  type StatusCategory,
} from '../api/queries';
import { Button, IconButton } from '../components/button';
import { FormDialog } from '../components/dialog';
import { Field, TextField } from '../components/field';
import { StatusLabel } from '../components/issue';
import { Menu, MenuChoice, MenuDivider, MenuHeading, MenuItem, SubMenu } from '../components/menu';
import { LoadProblem } from '../components/notes';
import { RoleNeeded } from '../components/role-needed';
import { Select } from '../components/select';
import { rowStyle, Table, Th } from '../components/table';
import { useToast } from '../components/toast';
import { useTitle } from '../use-title';
import { useCurrentProject } from './project';
import { SettingsSegments } from './time-settings';

/* Statuses, the columns that show them, and their card limits. Saved in one go. */

const categories: { value: StatusCategory; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'active', label: 'In progress' },
  { value: 'done', label: 'Done' },
];
const categoryName = (category: StatusCategory) =>
  categories.find((item) => item.value === category)!.label;

/** A status while it is being edited. "place" is its own name here, kept while it has no id yet. */
type DraftStatus = {
  place: string;
  id: string | null;
  name: string;
  category: StatusCategory;
  issues: number;
};
type DraftColumn = {
  place: string;
  id: string | null;
  name: string;
  minCards: number | null;
  maxCards: number | null;
  statuses: string[];
};
type Draft = {
  settingsVersion: number;
  statuses: DraftStatus[];
  columns: DraftColumn[];
  /** Statuses with no column, in order. */
  off: string[];
  removed: { id: string; place: string; name: string; issues: number; moveTo: string }[];
};

const offBoardId = 'off-the-board';
let made = 0;
const newPlace = () => `new-${(made += 1)}`;

function draftOf(settings: BoardSettings): Draft {
  const statuses = settings.statuses.map((status) => ({
    place: status.id,
    id: status.id,
    name: status.name,
    category: status.category,
    issues: status.issues,
  }));
  return {
    settingsVersion: settings.settingsVersion,
    statuses,
    columns: settings.columns.map((column) => ({
      place: column.id,
      id: column.id,
      name: column.name,
      minCards: column.minCards,
      maxCards: column.maxCards,
      statuses: settings.statuses
        .filter((status) => status.columnId === column.id)
        .map((status) => status.id),
    })),
    off: settings.statuses.filter((status) => status.columnId === null).map((status) => status.id),
    removed: [],
  };
}

/** The board order: down each column in turn, then the statuses that aren't on it. */
/**
 * A project keeps at least one To do and one Done status, so the last of either can't go. The
 * server refuses it too; saying so here means nobody chooses where the issues go for nothing.
 */
function whyItStays(draft: Draft, status: DraftStatus): string | null {
  if (status.category === 'active') return null;
  const others = draft.statuses.filter(
    (item) => item.place !== status.place && item.category === status.category,
  );
  if (others.length > 0) return null;
  return `A project keeps at least one ${categoryName(status.category)} status.`;
}

const orderOf = (draft: Draft) => [
  ...draft.columns.flatMap((column) => column.statuses),
  ...draft.off,
];

function bodyOf(draft: Draft) {
  const order = orderOf(draft);
  const find = (place: string) => draft.statuses.find((status) => status.place === place)!;
  return {
    settingsVersion: draft.settingsVersion,
    statuses: order.map((place) => {
      const status = find(place);
      return { id: status.id, name: status.name, category: status.category };
    }),
    columns: draft.columns.map((column) => ({
      id: column.id,
      name: column.name,
      minCards: column.minCards,
      maxCards: column.maxCards,
      statuses: column.statuses.map((place) => order.indexOf(place)),
    })),
    removed: draft.removed.map((gone) => ({ id: gone.id, moveTo: order.indexOf(gone.moveTo) })),
  };
}

export function BoardSettings() {
  const project = useCurrentProject();
  useTitle('Board settings', project.name);
  const settings = useBoardSettings();
  const save = useSaveBoardSettings();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [asking, setAsking] = useState<DraftStatus | null>(null);
  // A press must move before it drags, or opening a menu on a row would start one and eat the click.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const now = draft ?? (settings.data ? draftOf(settings.data) : null);

  if (settings.error && !settings.data) {
    return <LoadProblem error={settings.error} retry={() => void settings.refetch()} />;
  }
  if (!project.permissions.includes('project.settings')) {
    return <RoleNeeded role="project manager" page="Settings" />;
  }
  if (!now) return null;

  const statusAt = (place: string) => now.statuses.find((status) => status.place === place)!;
  const change = (next: Draft) => {
    if (save.error) save.reset(); // The old message doesn't belong to what they are editing now.
    setDraft(next);
  };
  const columnOf = (place: string) =>
    now.columns.find((column) => column.statuses.includes(place)) ?? null;

  /** Takes a status out of wherever it is, then puts it where it should go. */
  const putStatus = (place: string, into: string | null, at?: number) => {
    const columns = now.columns.map((column) => ({
      ...column,
      statuses: column.statuses.filter((item) => item !== place),
    }));
    const off = now.off.filter((item) => item !== place);
    if (into === null) {
      change({
        ...now,
        columns,
        off: [...off.slice(0, at ?? off.length), place, ...off.slice(at ?? off.length)],
      });
      return;
    }
    change({
      ...now,
      off,
      columns: columns.map((column) =>
        column.place === into
          ? {
              ...column,
              statuses: [
                ...column.statuses.slice(0, at ?? column.statuses.length),
                place,
                ...column.statuses.slice(at ?? column.statuses.length),
              ],
            }
          : column,
      ),
    });
  };

  const moveStatus = (place: string, by: -1 | 1) => {
    const column = columnOf(place);
    const list = column ? column.statuses : now.off;
    const at = list.indexOf(place);
    const next = at + by;
    if (next < 0 || next >= list.length) return;
    putStatus(place, column?.place ?? null, next);
  };

  const moveColumn = (place: string, by: -1 | 1) => {
    const at = now.columns.findIndex((column) => column.place === place);
    const next = at + by;
    if (next < 0 || next >= now.columns.length) return;
    const columns = [...now.columns];
    const [moved] = columns.splice(at, 1);
    columns.splice(next, 0, moved!);
    change({ ...now, columns });
  };

  const addColumn = () =>
    change({
      ...now,
      columns: [
        ...now.columns,
        {
          place: newPlace(),
          id: null,
          name: `Column ${now.columns.length + 1}`,
          minCards: null,
          maxCards: null,
          statuses: [],
        },
      ],
    });

  const removeColumn = (place: string) => {
    const column = now.columns.find((item) => item.place === place)!;
    change({
      ...now,
      columns: now.columns.filter((item) => item.place !== place),
      off: [...now.off, ...column.statuses],
    });
  };

  const addStatus = (name: string, category: StatusCategory) => {
    const place = newPlace();
    const first = now.columns[0];
    change({
      ...now,
      statuses: [...now.statuses, { place, id: null, name, category, issues: 0 }],
      columns: first
        ? now.columns.map((column) =>
            column.place === first.place
              ? { ...column, statuses: [...column.statuses, place] }
              : column,
          )
        : now.columns,
      off: first ? now.off : [...now.off, place],
    });
  };

  /** A status with issues asks where they go. One without simply leaves. */
  const startRemoving = (status: DraftStatus) => {
    if (status.id === null) return dropStatus(status, status.place);
    if (status.issues === 0) {
      const other = orderOf(now).find((place) => place !== status.place);
      if (other) return dropStatus(status, other);
    }
    setAsking(status);
  };

  const dropStatus = (status: DraftStatus, moveTo: string) => {
    const columns = now.columns.map((column) => ({
      ...column,
      statuses: column.statuses.filter((item) => item !== status.place),
    }));
    change({
      ...now,
      columns,
      off: now.off.filter((item) => item !== status.place),
      statuses: now.statuses.filter((item) => item.place !== status.place),
      removed:
        status.id === null
          ? now.removed
          : [
              ...now.removed,
              {
                id: status.id,
                place: status.place,
                name: status.name,
                issues: status.issues,
                moveTo,
              },
            ],
    });
    setAsking(null);
  };

  const changed = draft !== null;
  const problem = save.error ? save.error.message : undefined;
  const submit = () => {
    save.mutate(bodyOf(now), {
      onSuccess: () => {
        setDraft(null);
        toast({ title: 'Board saved' });
      },
    });
  };

  return (
    <div className="flex flex-col gap-8 px-8 pt-6 pb-8">
      <SettingsSegments />
      <DndContext
        sensors={sensors}
        onDragEnd={({ active, over }) => {
          if (!over) return;
          const into = String(over.id);
          putStatus(String(active.id), into === offBoardId ? null : into);
        }}
      >
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-title-sm">Columns</h2>
            <p className="max-w-205 text-text-subtle">
              A column shows one or more statuses. Drag a status to another column, or use its menu.
            </p>
          </div>
          <div className="flex items-stretch gap-3 overflow-x-auto pb-1">
            {now.columns.map((column, place) => (
              <ColumnCard
                key={column.place}
                column={column}
                first={place === 0}
                last={place === now.columns.length - 1}
                statusAt={statusAt}
                columns={now.columns}
                onMove={(by) => moveColumn(column.place, by)}
                onRemove={() => removeColumn(column.place)}
                onChange={(next) =>
                  change({
                    ...now,
                    columns: now.columns.map((item) =>
                      item.place === column.place ? { ...item, ...next } : item,
                    ),
                  })
                }
                onStatus={{
                  move: moveStatus,
                  put: putStatus,
                  rename: (status, name) =>
                    change({
                      ...now,
                      statuses: now.statuses.map((item) =>
                        item.place === status ? { ...item, name } : item,
                      ),
                    }),
                  category: (status, category) =>
                    change({
                      ...now,
                      statuses: now.statuses.map((item) =>
                        item.place === status ? { ...item, category } : item,
                      ),
                    }),
                  remove: (status) => startRemoving(statusAt(status)),
                  stays: (status) => whyItStays(now, status),
                }}
              />
            ))}
            <button
              type="button"
              onClick={addColumn}
              className="flex min-h-49 w-32 flex-col items-center justify-center gap-2 rounded-8 border border-dashed border-line-medium text-body-md-strong text-text-subtle hover:bg-bg-hover"
            >
              <Plus size={16} aria-hidden />
              Add column
            </button>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-title-sm">Not on the board</h2>
            <p className="max-w-205 text-text-subtle">
              Issues in these statuses don’t show on the board. They still show in the backlog,
              lists and search.
            </p>
          </div>
          <OffBoardArea
            places={now.off}
            statusAt={statusAt}
            columns={now.columns}
            onStatus={{
              move: moveStatus,
              put: putStatus,
              rename: (status, name) =>
                change({
                  ...now,
                  statuses: now.statuses.map((item) =>
                    item.place === status ? { ...item, name } : item,
                  ),
                }),
              category: (status, category) =>
                change({
                  ...now,
                  statuses: now.statuses.map((item) =>
                    item.place === status ? { ...item, category } : item,
                  ),
                }),
              remove: (status) => startRemoving(statusAt(status)),
              stays: (status) => whyItStays(now, status),
            }}
          />
        </section>
      </DndContext>

      <Statuses
        draft={now}
        onAdd={addStatus}
        onRename={(place, name) =>
          change({
            ...now,
            statuses: now.statuses.map((item) => (item.place === place ? { ...item, name } : item)),
          })
        }
        onCategory={(place, category) =>
          change({
            ...now,
            statuses: now.statuses.map((item) =>
              item.place === place ? { ...item, category } : item,
            ),
          })
        }
        onRemove={(place) => startRemoving(statusAt(place))}
      />

      <div className="flex flex-col gap-3">
        {problem && (
          <p role="alert" className="text-body-md text-red-600">
            {problem}
          </p>
        )}
        <div className="flex items-center gap-4">
          <Button onClick={submit} busy={save.isPending} disabled={!changed}>
            Save changes
          </Button>
          {changed && (
            <Button
              kind="subtle"
              onClick={() => {
                save.reset();
                setDraft(null);
              }}
            >
              Cancel
            </Button>
          )}
          <p className="text-text-subtle">
            Everyone sees the board change at once. Issues never move on their own.
          </p>
        </div>
      </div>

      {asking && (
        <RemoveStatus
          status={asking}
          others={orderOf(now)
            .filter((place) => place !== asking.place)
            .map(statusAt)}
          onClose={() => setAsking(null)}
          onRemove={(moveTo) => dropStatus(asking, moveTo)}
        />
      )}
    </div>
  );
}

type StatusActions = {
  move: (place: string, by: -1 | 1) => void;
  put: (place: string, into: string | null, at?: number) => void;
  rename: (place: string, name: string) => void;
  category: (place: string, category: StatusCategory) => void;
  remove: (place: string) => void;
  /** Why this status can't be removed, if it can't. */
  stays: (status: DraftStatus) => string | null;
};

function ColumnCard({
  column,
  first,
  last,
  statusAt,
  columns,
  onMove,
  onRemove,
  onChange,
  onStatus,
}: {
  column: DraftColumn;
  first: boolean;
  last: boolean;
  statusAt: (place: string) => DraftStatus;
  columns: DraftColumn[];
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onChange: (next: Partial<DraftColumn>) => void;
  onStatus: StatusActions;
}) {
  const [renaming, setRenaming] = useState(false);
  const [limits, setLimits] = useState(false);
  const { setNodeRef, isOver } = useDroppable({ id: column.place });
  const limit =
    column.minCards === null && column.maxCards === null
      ? 'No limit'
      : column.minCards !== null && column.maxCards !== null
        ? `${column.minCards} to ${column.maxCards} cards`
        : column.minCards !== null
          ? `At least ${column.minCards} cards`
          : `At most ${column.maxCards} cards`;
  return (
    <section
      ref={setNodeRef}
      aria-label={column.name}
      className={clsx(
        'flex w-59 shrink-0 flex-col rounded-8 p-3',
        isOver ? 'bg-brand-50 inset-ring-2 inset-ring-brand-600' : 'bg-bg-sunken',
      )}
    >
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-body-md-strong">{column.name}</h3>
        <Menu
          trigger={<IconButton icon={Ellipsis} label={`Actions for ${column.name}`} />}
          label={`Actions for ${column.name}`}
          align="end"
        >
          <MenuItem icon={Pencil} onSelect={() => setRenaming(true)}>
            Rename column
          </MenuItem>
          <MenuItem icon={Ruler} onSelect={() => setLimits(true)}>
            Card limits
          </MenuItem>
          <MenuItem icon={ArrowLeft} disabled={first} onSelect={() => onMove(-1)}>
            Move left
          </MenuItem>
          <MenuItem icon={ArrowRight} disabled={last} onSelect={() => onMove(1)}>
            Move right
          </MenuItem>
          <MenuDivider />
          <MenuItem icon={Trash2} danger onSelect={onRemove}>
            Remove column
          </MenuItem>
        </Menu>
      </div>
      <ul className="flex flex-1 flex-col gap-2 py-3">
        {column.statuses.map((place, at) => (
          <StatusRow
            key={place}
            status={statusAt(place)}
            first={at === 0}
            last={at === column.statuses.length - 1}
            columns={columns}
            inColumn={column.place}
            actions={onStatus}
          />
        ))}
        {column.statuses.length === 0 && (
          <li className="px-1 py-1.5 text-body-sm text-text-subtlest">
            No status. Nothing shows here.
          </li>
        )}
      </ul>
      <p className="text-body-sm text-text-subtlest">{limit}</p>
      {renaming && (
        <RenameDialog
          what="column"
          name={column.name}
          onClose={() => setRenaming(false)}
          onSave={(name) => {
            onChange({ name });
            setRenaming(false);
          }}
        />
      )}
      {limits && (
        <LimitsDialog
          column={column}
          onClose={() => setLimits(false)}
          onSave={(next) => {
            onChange(next);
            setLimits(false);
          }}
        />
      )}
    </section>
  );
}

function OffBoardArea({
  places,
  statusAt,
  columns,
  onStatus,
}: {
  places: string[];
  statusAt: (place: string) => DraftStatus;
  columns: DraftColumn[];
  onStatus: StatusActions;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: offBoardId });
  return (
    <div
      ref={setNodeRef}
      aria-label="Not on the board"
      className={clsx(
        'flex w-59 flex-col rounded-8 p-3',
        isOver ? 'bg-brand-50 inset-ring-2 inset-ring-brand-600' : 'bg-bg-sunken',
      )}
    >
      <ul className="flex flex-col gap-2">
        {places.map((place, at) => (
          <StatusRow
            key={place}
            status={statusAt(place)}
            first={at === 0}
            last={at === places.length - 1}
            columns={columns}
            inColumn={null}
            actions={onStatus}
          />
        ))}
      </ul>
      <p className={clsx('text-body-sm text-text-subtlest', places.length > 0 && 'pt-3')}>
        Drag a status here to take it off the board.
      </p>
    </div>
  );
}

function StatusRow({
  status,
  first,
  last,
  columns,
  inColumn,
  actions,
}: {
  status: DraftStatus;
  first: boolean;
  last: boolean;
  columns: DraftColumn[];
  inColumn: string | null;
  actions: StatusActions;
}) {
  const [renaming, setRenaming] = useState(false);
  // Only the pointer handlers: dnd-kit's attributes would make the row itself a button, and the
  // menu inside it could then no longer be opened from the keyboard.
  const { setNodeRef, listeners } = useDraggable({ id: status.place });
  const stays = actions.stays(status);
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className="flex items-center gap-2 rounded-6 bg-bg-raised py-1.5 pr-1 pl-2.5 shadow-raised"
    >
      <span className="min-w-0 flex-1 truncate">
        <StatusLabel status={{ ...status, id: status.place }} />
      </span>
      <span className="text-body-sm text-text-subtlest tabular-nums">{status.issues}</span>
      <Menu
        trigger={<IconButton icon={Ellipsis} label={`Actions for ${status.name}`} />}
        label={`Actions for ${status.name}`}
        align="end"
      >
        <MenuItem icon={Pencil} onSelect={() => setRenaming(true)}>
          Rename status
        </MenuItem>
        <SubMenu icon={Tag} label="Change category">
          <MenuChoice
            value={status.category}
            onChange={(category) => actions.category(status.place, category)}
            options={categories}
          />
        </SubMenu>
        <SubMenu icon={Columns3} label="Move to column">
          <MenuChoice
            value={inColumn ?? offBoardId}
            onChange={(into) => actions.put(status.place, into === offBoardId ? null : into)}
            options={[
              ...columns.map((column) => ({ value: column.place, label: column.name })),
              { value: offBoardId, label: 'Not on the board' },
            ]}
          />
        </SubMenu>
        <MenuItem icon={ArrowUp} disabled={first} onSelect={() => actions.move(status.place, -1)}>
          Move up
        </MenuItem>
        <MenuItem icon={ArrowDown} disabled={last} onSelect={() => actions.move(status.place, 1)}>
          Move down
        </MenuItem>
        <MenuDivider />
        <MenuItem
          icon={Trash2}
          danger
          disabled={stays !== null}
          onSelect={() => actions.remove(status.place)}
        >
          Remove status
        </MenuItem>
        {stays && <MenuHeading>{stays}</MenuHeading>}
      </Menu>
      {renaming && (
        <RenameDialog
          what="status"
          name={status.name}
          onClose={() => setRenaming(false)}
          onSave={(name) => {
            actions.rename(status.place, name);
            setRenaming(false);
          }}
        />
      )}
    </li>
  );
}

function Statuses({
  draft,
  onAdd,
  onRename,
  onCategory,
  onRemove,
}: {
  draft: Draft;
  onAdd: (name: string, category: StatusCategory) => void;
  onRename: (place: string, name: string) => void;
  onCategory: (place: string, category: StatusCategory) => void;
  onRemove: (place: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const order = useMemo(() => orderOf(draft), [draft]);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-end gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h2 className="text-title-sm">Statuses</h2>
          <p className="max-w-205 text-text-subtle">
            A status belongs to a category. Its colour comes from the category, so nothing is set by
            hand.
          </p>
        </div>
        <Button kind="secondary" icon={Plus} onClick={() => setAdding(true)}>
          Add status
        </Button>
      </div>
      <div className="max-w-205">
        <Table
          label="Statuses"
          minWidth="min-w-150"
          head={
            <>
              <Th>Status</Th>
              <Th className="w-55">Category</Th>
              <Th className="w-30">Issues</Th>
              <Th className="w-15">
                <span className="sr-only">Actions</span>
              </Th>
            </>
          }
        >
          {order.map((place) => {
            const status = draft.statuses.find((item) => item.place === place)!;
            const stays = whyItStays(draft, status);
            return (
              <tr key={place} className={rowStyle}>
                <td className="px-4 py-2">
                  <StatusLabel status={{ ...status, id: status.place }} />
                </td>
                <td className="px-4 py-2">{categoryName(status.category)}</td>
                <td className="px-4 py-2 tabular-nums">{status.issues}</td>
                <td className="px-4 py-2 text-right">
                  <Menu
                    trigger={<IconButton icon={Ellipsis} label={`Actions for ${status.name}`} />}
                    label={`Actions for ${status.name}`}
                    align="end"
                  >
                    <MenuHeading>{status.name}</MenuHeading>
                    <MenuItem icon={Pencil} onSelect={() => setRenaming(place)}>
                      Rename status
                    </MenuItem>
                    <SubMenu icon={Tag} label="Change category">
                      <MenuChoice
                        value={status.category}
                        onChange={(category) => onCategory(place, category)}
                        options={categories}
                      />
                    </SubMenu>
                    <MenuItem
                      icon={Trash2}
                      danger
                      disabled={stays !== null}
                      onSelect={() => onRemove(place)}
                    >
                      Remove status
                    </MenuItem>
                    {stays && <MenuHeading>{stays}</MenuHeading>}
                  </Menu>
                </td>
              </tr>
            );
          })}
        </Table>
      </div>
      {adding && (
        <AddStatus
          onClose={() => setAdding(false)}
          onAdd={(name, category) => {
            onAdd(name, category);
            setAdding(false);
          }}
        />
      )}
      {renaming && (
        <RenameDialog
          what="status"
          name={draft.statuses.find((item) => item.place === renaming)!.name}
          onClose={() => setRenaming(null)}
          onSave={(name) => {
            onRename(renaming, name);
            setRenaming(null);
          }}
        />
      )}
    </section>
  );
}

function RenameDialog({
  what,
  name,
  onClose,
  onSave,
}: {
  what: 'status' | 'column';
  name: string;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [next, setNext] = useState(name);
  const trimmed = next.trim();
  return (
    <FormDialog
      open
      title={what === 'status' ? 'Rename status' : 'Rename column'}
      submitLabel="Save name"
      onClose={onClose}
      dirty={trimmed !== name}
      submitDisabled={trimmed === ''}
      onSubmit={() => onSave(trimmed)}
    >
      <TextField
        label="Name"
        autoComplete="off"
        value={next}
        maxLength={40}
        onChange={(event) => setNext(event.target.value)}
        hint="It changes when you save the board."
      />
    </FormDialog>
  );
}

function AddStatus({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (name: string, category: StatusCategory) => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<StatusCategory>('active');
  const trimmed = name.trim();
  return (
    <FormDialog
      open
      title="Add status"
      submitLabel="Add status"
      onClose={onClose}
      dirty={trimmed !== ''}
      submitDisabled={trimmed === ''}
      onSubmit={() => onAdd(trimmed, category)}
    >
      <TextField
        label="Name"
        autoComplete="off"
        value={name}
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
        hint="It joins the first column. Move it from there."
      />
      <Field label="Category">
        {(control) => (
          <Select {...control} value={category} onChange={setCategory} options={categories} />
        )}
      </Field>
    </FormDialog>
  );
}

function LimitsDialog({
  column,
  onClose,
  onSave,
}: {
  column: DraftColumn;
  onClose: () => void;
  onSave: (next: { minCards: number | null; maxCards: number | null }) => void;
}) {
  const [smallest, setSmallest] = useState(column.minCards?.toString() ?? '');
  const [largest, setLargest] = useState(column.maxCards?.toString() ?? '');
  const read = (text: string) => (text.trim() === '' ? null : Number(text));
  const min = read(smallest);
  const max = read(largest);
  const wrong =
    (min !== null && (!Number.isInteger(min) || min < 1)) ||
    (max !== null && (!Number.isInteger(max) || max < 1))
      ? 'Use a whole number of 1 or more'
      : min !== null && max !== null && min > max
        ? 'The smallest can’t be above the largest'
        : undefined;
  return (
    <FormDialog
      open
      title={`Card limits for ${column.name}`}
      description="Outside the limits the column says so. It never stops a move."
      submitLabel="Save limits"
      onClose={onClose}
      error={wrong}
      onSubmit={() => !wrong && onSave({ minCards: min, maxCards: max })}
    >
      <TextField
        label="Smallest"
        inputMode="numeric"
        autoComplete="off"
        value={smallest}
        maxLength={3}
        onChange={(event) => setSmallest(event.target.value)}
        hint="Leave empty for no smallest."
      />
      <TextField
        label="Largest"
        inputMode="numeric"
        autoComplete="off"
        value={largest}
        maxLength={3}
        onChange={(event) => setLargest(event.target.value)}
        hint="Leave empty for no largest."
      />
    </FormDialog>
  );
}

function RemoveStatus({
  status,
  others,
  onClose,
  onRemove,
}: {
  status: DraftStatus;
  others: DraftStatus[];
  onClose: () => void;
  onRemove: (moveTo: string) => void;
}) {
  const [moveTo, setMoveTo] = useState(others[0]?.place ?? '');
  const count = status.issues;
  return (
    <FormDialog
      open
      title={`Remove ${status.name}?`}
      submitLabel="Remove status"
      onClose={onClose}
      onSubmit={() => moveTo && onRemove(moveTo)}
    >
      <p>
        {count === 1 ? '1 issue is' : `${count} issues are`} in {status.name}. Choose where they go.
        Archived issues move too.
      </p>
      <Field label="Move them to">
        {(control) => (
          <Select
            {...control}
            value={moveTo}
            onChange={setMoveTo}
            options={others.map((other) => ({
              value: other.place,
              label: `${other.name} (${categoryName(other.category)})`,
            }))}
          />
        )}
      </Field>
      <p className="text-body-sm text-text-subtle">
        Each move is kept in history, under your name. {status.name} is removed when you save.
      </p>
    </FormDialog>
  );
}
