import { Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, IconButton } from '../../components/button';
import { StatusLabel } from '../../components/issue';
import { Menu, MenuHeading, MenuItem } from '../../components/menu';
import { categoryName } from '../../components/status-dialogs';
import { rowStyle, Table, Th } from '../../components/table';
import { fieldName, whoName } from './dialogs';
import { moveId, sayMove, type DraftMove, type DraftStatus } from './draft';

/** A status in a narrow column. A long name is cut, and shown in full on hover. */
function LongLabel({ status }: { status: DraftStatus }) {
  return (
    <span
      title={status.name}
      className="flex min-w-0 *:block *:min-w-0 *:shrink *:truncate *:leading-5"
    >
      <StatusLabel status={status} />
    </span>
  );
}

/** The statuses as a table. Here too, a new one shows as soon as it is added. */
export function StatusesList({
  statuses,
  whyItStays,
  onEdit,
  onRemove,
}: {
  statuses: DraftStatus[];
  /** Why a status can't be removed, or null when it can. */
  whyItStays: (status: DraftStatus) => string | null;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <section className="flex max-w-150 flex-col gap-3">
      <h2 className="text-title-sm">Statuses</h2>
      <Table
        label="Statuses"
        minWidth="min-w-80"
        head={
          <>
            <Th>Status</Th>
            <Th className="w-28">Category</Th>
            <Th className="w-20 text-right">Issues</Th>
            <Th className="w-14">
              <span className="sr-only">Actions</span>
            </Th>
          </>
        }
      >
        {statuses.map((status) => {
          const { id, category, issues } = status;
          const name = status.name.trim() || 'No name';
          const stays = whyItStays(status);
          return (
            <tr key={id} data-row={id} className={rowStyle}>
              <td className="py-2 pr-2 pl-4">
                <LongLabel status={{ ...status, name }} />
              </td>
              <td className="px-4 py-2">{categoryName(category)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{issues}</td>
              <td className="py-2 pr-4 text-right">
                <Menu
                  trigger={<IconButton icon={Ellipsis} label={`Actions for ${name}`} />}
                  label={`Actions for ${name}`}
                  align="end"
                >
                  <MenuHeading>{name}</MenuHeading>
                  <MenuItem icon={Pencil} onSelect={() => onEdit(id)}>
                    Edit in diagram
                  </MenuItem>
                  <MenuItem
                    icon={Trash2}
                    danger
                    disabled={stays !== null}
                    onSelect={() => onRemove(id)}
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
    </section>
  );
}

/** The moves of a restricted workflow as a table, for those who would rather read than draw. */
export function MovesList({
  statuses,
  moves,
  onAdd,
  onEdit,
  onRemove,
}: {
  statuses: DraftStatus[];
  moves: DraftMove[];
  onAdd: () => void;
  onEdit: (moveId: string) => void;
  onRemove: (moveId: string) => void;
}) {
  const statusAt = (id: string | null) => statuses.find((status) => status.id === id);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex max-w-270 items-end gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h2 className="text-title-sm">Moves</h2>
          <p className="text-text-subtle">
            A move is allowed only if it is in this list. The most exact move wins.
          </p>
        </div>
        <Button data-add-move kind="secondary" icon={Plus} onClick={onAdd}>
          Add move
        </Button>
      </div>
      <div className="max-w-270">
        <Table
          label="Moves"
          minWidth="min-w-230"
          head={
            <>
              <Th className="w-40">Name</Th>
              <Th className="w-44">From</Th>
              <Th className="w-44">To</Th>
              <Th className="w-40">Who</Th>
              <Th>Must be filled in</Th>
              <Th className="w-32">Subtasks</Th>
              <Th className="w-14">
                <span className="sr-only">Actions</span>
              </Th>
            </>
          }
        >
          {moves.map((move) => {
            const id = moveId(move);
            const said = sayMove(move, statuses);
            const from = statusAt(move.fromStatusId);
            const to = statusAt(move.toStatusId);
            return (
              <tr key={id} data-row={id} className={rowStyle}>
                <td className="truncate px-4 py-2" title={move.name ?? undefined}>
                  {move.name || '—'}
                </td>
                <td className="px-4 py-2">
                  {from ? (
                    <LongLabel status={from} />
                  ) : (
                    <span className="text-text-subtle">Any status</span>
                  )}
                </td>
                <td className="px-4 py-2">{to && <LongLabel status={to} />}</td>
                <td className="px-4 py-2">{whoName(move.who)}</td>
                <td className="px-4 py-2">
                  {move.requiredFields.length === 0
                    ? '—'
                    : move.requiredFields.map(fieldName).join(', ')}
                </td>
                <td className="px-4 py-2">{move.subtasksDone ? 'All finished' : '—'}</td>
                <td className="px-4 py-2 text-right">
                  <Menu
                    trigger={<IconButton icon={Ellipsis} label={`Actions for ${said}`} />}
                    label={`Actions for ${said}`}
                    align="end"
                  >
                    <MenuHeading>{said}</MenuHeading>
                    <MenuItem icon={Pencil} onSelect={() => onEdit(id)}>
                      Change move
                    </MenuItem>
                    <MenuItem icon={Trash2} danger onSelect={() => onRemove(id)}>
                      Remove move
                    </MenuItem>
                  </Menu>
                </td>
              </tr>
            );
          })}
        </Table>
      </div>
      {moves.length === 0 && (
        <p className="text-body-sm text-text-subtle">
          A restricted workflow needs at least one move, or nothing can be moved at all.
        </p>
      )}
    </section>
  );
}
