import clsx from 'clsx';
import { ArrowLeft, ArrowRight, Plus, Trash2, X } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import type { Move } from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { Checkbox, Field, TextField } from '../../components/field';
import { Select } from '../../components/select';
import { categories, categoryName } from '../../components/status-dialogs';
import { MoveFields, MoveNameField } from './dialogs';
import {
  moveId,
  problemsFor,
  putMove,
  removeMove,
  renameStatus,
  sayMove,
  setCategory,
  whyItStays,
  whyNoMove,
  type Draft,
  type DraftMove,
  type DraftStatus,
} from './draft';
import { sayIssues, type Selected } from './shared';
import type { Edit } from './use-draft';

const anyStatus = 'any';

type Shared = {
  draft: Draft;
  onEdit: Edit;
  onSelect: (next: Selected) => void;
  onClose: () => void;
  panel: Ref<HTMLElement>;
};

function Frame({
  label,
  title,
  onClose,
  panel,
  footer,
  children,
}: {
  label: string;
  title: string;
  onClose: () => void;
  panel: Ref<HTMLElement>;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <aside
      ref={panel}
      aria-label={label}
      onKeyDown={(event) => {
        // A list that was open has closed itself already.
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.stopPropagation();
        onClose();
      }}
      className="flex w-80 shrink-0 flex-col border-l border-line bg-bg-surface max-md:w-full max-md:border-t max-md:border-l-0"
    >
      <div className="flex items-start gap-2 px-4 pt-4 pb-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="text-body-sm text-text-subtlest">{label}</p>
          {/* It can have the focus, for when this takes the place of another panel. */}
          <h2 tabIndex={-1} className="rounded-4 text-title-sm wrap-break-word">
            {title}
          </h2>
        </div>
        <IconButton icon={X} label="Close" onClick={onClose} className="-mt-1 -mr-2" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-1 pb-4">
        {children}
      </div>
      <div className="border-t border-line px-4 py-3">{footer}</div>
    </aside>
  );
}

export function MovePanel({
  draft,
  move,
  onEdit,
  onSelect,
  onClose,
  onRemove,
  panel,
}: Shared & { move: DraftMove; onRemove: () => void }) {
  const id = moveId(move);
  const others = draft.moves.map(moveId).filter((other) => other !== id);
  const put = (next: Partial<Move>, group?: string) =>
    onEdit((now) => putMove(now, id, { ...move, ...next }), group);
  /** The new ends give the move a new id, so the selection follows it. */
  const point = (ends: Partial<Pick<Move, 'fromStatusId' | 'toStatusId'>>) => {
    const next = { ...move, ...ends };
    onEdit(
      (now) => putMove(now, id, next),
      undefined,
      () => onSelect({ kind: 'move', id: moveId(next) }),
    );
  };
  const starts = [{ id: null, name: 'Any status' }, ...draft.statuses].filter(
    (status) => whyNoMove(status.id, move.toStatusId, others) === null,
  );
  const ends = draft.statuses.filter(
    (status) => whyNoMove(move.fromStatusId, status.id, others) === null,
  );
  const leftOut = starts.length + ends.length < draft.statuses.length * 2 - 1;
  return (
    <Frame
      label="Move"
      title={sayMove(move, draft.statuses)}
      onClose={onClose}
      panel={panel}
      footer={
        <Button kind="subtle" icon={Trash2} onClick={onRemove} className="-ml-3 text-red-600!">
          Remove move
        </Button>
      }
    >
      <MoveNameField
        value={move.name ?? ''}
        onChange={(name) => put({ name: name || null }, `name:${id}`)}
      />
      <Field label="From">
        {(control) => (
          <Select
            {...control}
            value={move.fromStatusId ?? anyStatus}
            onChange={(from) => point({ fromStatusId: from === anyStatus ? null : from })}
            options={starts.map((status) => ({
              value: status.id ?? anyStatus,
              label: status.name,
            }))}
          />
        )}
      </Field>
      <Field
        label="To"
        hint={leftOut ? 'Statuses that would repeat another move aren’t listed.' : undefined}
      >
        {(control) => (
          <Select
            {...control}
            value={move.toStatusId}
            onChange={(to) => point({ toStatusId: to })}
            options={ends.map((status) => ({ value: status.id, label: status.name }))}
          />
        )}
      </Field>
      <MoveFields rules={move} onChange={put} />
    </Frame>
  );
}

/** What changing the category does to the issues that are in the status now. */
function sayEffect(was: DraftStatus | undefined, status: DraftStatus): string | undefined {
  if (!was || was.category === status.category || status.issues === 0) return undefined;
  const issues = sayIssues(status.issues);
  const one = status.issues === 1;
  if (status.category === 'done') {
    return `${issues} will count as finished when you save.`;
  }
  if (was.category === 'done') {
    return `${issues} will no longer count as finished when you save.`;
  }
  return `${issues} will count as ${categoryName(status.category).toLowerCase()} when you save. ${one ? 'It stays' : 'They stay'} in this status.`;
}

export function StatusPanel({
  draft,
  was,
  status,
  warnings,
  onEdit,
  onSelect,
  onClose,
  onAddMove,
  onRemove,
  panel,
}: Shared & {
  status: DraftStatus;
  /** The status as it was before the unsaved changes. */
  was: DraftStatus | undefined;
  warnings: string[];
  onAddMove: () => void;
  onRemove: () => void;
}) {
  const { id, name, category } = status;
  const problem = problemsFor(draft).find((note) => note.statusId === id)?.text;
  const stays = whyItStays(draft, status);
  const fromAny = { fromStatusId: null, toStatusId: id };
  const hasAny = draft.moves.some((move) => moveId(move) === moveId(fromAny));
  const into = draft.moves.filter((move) => move.toStatusId === id);
  const outOf = draft.moves.filter((move) => move.fromStatusId === id);
  // The last of its category can't change it either: a project keeps at least one of each.
  const effect = stays ?? sayEffect(was, status);
  return (
    <Frame
      label="Status"
      title={name.trim() || 'No name'}
      onClose={onClose}
      panel={panel}
      footer={
        <Button
          kind="subtle"
          icon={Trash2}
          onClick={onRemove}
          disabled={stays !== null}
          title={stays ?? undefined}
          className={clsx('-ml-3', stays === null && 'text-red-600!')}
        >
          Remove status
        </Button>
      }
    >
      <TextField
        label="Name"
        autoComplete="off"
        value={name}
        maxLength={40}
        error={problem}
        onChange={(event) => {
          const next = event.target.value;
          onEdit((now) => renameStatus(now, id, next), `name:${id}`);
        }}
      />
      <Field label="Category" hint={effect}>
        {(control) => (
          <Select
            {...control}
            value={category}
            onChange={(next) => onEdit((now) => setCategory(now, id, next))}
            options={categories}
            disabled={stays !== null}
          />
        )}
      </Field>
      <p className="text-text-subtle tabular-nums">
        {status.isNew
          ? 'New. It gets a column on the board when you save.'
          : status.issues === 0
            ? 'No issues are in this status.'
            : `${status.issues === 1 ? '1 issue is' : `${status.issues} issues are`} in this status.`}
      </p>
      {warnings.map((warning) => (
        <p key={warning} className="text-body-sm-strong text-orange-600">
          {warning}
        </p>
      ))}
      {draft.workflow === 'restricted' && (
        <>
          <label className="flex items-center gap-2">
            <Checkbox
              checked={hasAny}
              onChange={() =>
                onEdit((now) =>
                  hasAny
                    ? removeMove(now, moveId(fromAny))
                    : putMove(now, null, {
                        ...fromAny,
                        name: null,
                        who: 'anyone',
                        requiredFields: [],
                        subtasksDone: false,
                      }),
                )
              }
            />
            Any status can move here
          </label>
          <MoveLinks
            title="Moves in"
            none="No move leads here."
            moves={into}
            icon={ArrowLeft}
            say={(move) => sayEnd(draft, move.fromStatusId)}
            onSelect={onSelect}
          />
          <div className="flex flex-col items-start gap-1">
            <MoveLinks
              title="Moves out"
              none="No move leads on from here."
              moves={outOf}
              icon={ArrowRight}
              say={(move) => sayEnd(draft, move.toStatusId)}
              onSelect={onSelect}
            />
            <Button kind="subtle" icon={Plus} onClick={onAddMove} className="-ml-3">
              Add move from here
            </Button>
          </div>
        </>
      )}
    </Frame>
  );
}

const sayEnd = (draft: Draft, id: string | null) =>
  id === null ? 'Any status' : (draft.statuses.find((status) => status.id === id)?.name ?? '');

function MoveLinks({
  title,
  none,
  moves,
  icon: Icon,
  say,
  onSelect,
}: {
  title: string;
  none: string;
  moves: DraftMove[];
  icon: typeof ArrowLeft;
  say: (move: DraftMove) => string;
  onSelect: (next: Selected) => void;
}) {
  return (
    <section className="flex w-full flex-col gap-1">
      <h3 className="text-body-sm-strong text-text-subtle">{title}</h3>
      {moves.length === 0 ? (
        <p className="text-body-sm text-text-subtlest">{none}</p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {moves.map((move) => (
            <li key={moveId(move)}>
              <button
                type="button"
                onClick={() => onSelect({ kind: 'move', id: moveId(move) })}
                className="flex min-h-8 w-full items-center gap-2 rounded-6 px-2 py-1 text-left hover:bg-brand-50"
              >
                <Icon size={16} aria-hidden className="shrink-0 text-text-subtlest" />
                <span className="max-w-3/5 shrink-0 truncate" title={say(move)}>
                  {say(move)}
                </span>{' '}
                {move.name?.trim() && (
                  <span
                    className="ml-auto min-w-0 truncate text-body-sm text-text-subtlest"
                    title={move.name}
                  >
                    {move.name}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
