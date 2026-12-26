import clsx from 'clsx';
import { Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  useSaveWorkflow,
  useWorkflow,
  type Move,
  type MoveField,
  type MoveWho,
  type WorkflowSettings as Settings,
} from '../api/queries';
import { Button, IconButton } from '../components/button';
import { FormDialog } from '../components/dialog';
import { Checkbox, Field } from '../components/field';
import { StatusLabel } from '../components/issue';
import { Menu, MenuHeading, MenuItem } from '../components/menu';
import { LoadProblem } from '../components/notes';
import { RoleNeeded } from '../components/role-needed';
import { Select } from '../components/select';
import { rowStyle, Table, Th } from '../components/table';
import { useTitle } from '../use-title';
import { useCurrentProject } from './project';
import { SettingsSegments } from './time-settings';

type Status = Settings['statuses'][number];

/** Being edited. Nothing is written until Save changes. */
type Draft = { settingsVersion: number; workflow: 'open' | 'restricted'; moves: Move[] };

const anyStatus = 'any';

const whoOptions: { value: MoveWho; label: string }[] = [
  { value: 'anyone', label: 'Anyone who can change issues' },
  { value: 'assignee', label: 'The assignee' },
  { value: 'managers', label: 'Project managers only' },
];
const whoName = (who: MoveWho) =>
  ({ anyone: 'Anyone', assignee: 'The assignee', managers: 'Project managers' })[who];

const fieldOptions: { value: MoveField; label: string }[] = [
  { value: 'assignee', label: 'Assignee' },
  { value: 'points', label: 'Points' },
  { value: 'estimate', label: 'Time estimate' },
  { value: 'due', label: 'Due date' },
  { value: 'description', label: 'Description' },
];
const fieldName = (field: MoveField) =>
  fieldOptions.find((option) => option.value === field)!.label;

/** A move's own name, used where one has to be told from another. */
const nameOf = (move: Move) => `${move.fromStatusId ?? anyStatus}>${move.toStatusId}`;

/**
 * The simple straight line a project starts from: each status leads to the next, in board order.
 * It is only a suggestion, and the person changes it before saving.
 */
export function straightLine(statuses: Status[]): Move[] {
  return statuses.slice(0, -1).map((status, place) => ({
    fromStatusId: status.id,
    toStatusId: statuses[place + 1]!.id,
    who: 'anyone' as const,
    requiredFields: [],
    subtasksDone: false,
  }));
}

/**
 * The two warnings the screen gives before saving. Neither stops a save: a project may want a
 * status that only the settings can reach.
 */
export function warningsFor(statuses: Status[], moves: Move[]): string[] {
  const into = new Set<string>();
  const outOf = new Set<string>();
  for (const move of moves) {
    into.add(move.toStatusId);
    if (move.fromStatusId === null) {
      for (const status of statuses) if (status.id !== move.toStatusId) outOf.add(status.id);
    } else {
      outOf.add(move.fromStatusId);
    }
  }
  const said: string[] = [];
  for (const status of statuses) {
    if (!into.has(status.id)) said.push(`Nothing leads to ${status.name}.`);
    if (status.category !== 'done' && !outOf.has(status.id)) {
      said.push(`Nothing leads out of ${status.name}.`);
    }
  }
  return said;
}

export function WorkflowSettingsPage() {
  const project = useCurrentProject();
  useTitle('Workflow', project.name);
  const settings = useWorkflow();
  const save = useSaveWorkflow();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const server = settings.data;
  const now = useMemo<Draft | null>(
    () =>
      draft ??
      (server
        ? {
            settingsVersion: server.settingsVersion,
            workflow: server.workflow,
            moves: server.moves,
          }
        : null),
    [draft, server],
  );
  const statuses = useMemo(() => server?.statuses ?? [], [server]);
  const warnings = useMemo(
    () => (now && now.workflow === 'restricted' ? warningsFor(statuses, now.moves) : []),
    [now, statuses],
  );

  if (!project.permissions.includes('project.settings')) {
    return <RoleNeeded role="project manager" page="Settings" />;
  }
  if (settings.error && !settings.data) {
    return <LoadProblem error={settings.error} retry={() => void settings.refetch()} />;
  }
  if (!now) return null;

  const change = (next: Draft) => {
    if (save.error) save.reset();
    setDraft(next);
  };
  const statusAt = (id: string) => statuses.find((status) => status.id === id);
  const changed = draft !== null;
  const problem = save.error ? save.error.message : undefined;

  const chooseWorkflow = (workflow: 'open' | 'restricted') => {
    if (workflow === now.workflow) return;
    // Turning it on with nothing in it would refuse every move, so start from a straight line.
    const moves =
      workflow === 'restricted' && now.moves.length === 0 ? straightLine(statuses) : now.moves;
    change({ ...now, workflow, moves });
  };

  const putMove = (was: string | null, move: Move) => {
    const moves =
      was === null
        ? [...now.moves, move]
        : now.moves.map((item) => (nameOf(item) === was ? move : item));
    change({ ...now, moves });
  };
  const removeMove = (name: string) =>
    change({ ...now, moves: now.moves.filter((move) => nameOf(move) !== name) });

  const submit = () =>
    save.mutate(
      { settingsVersion: now.settingsVersion, workflow: now.workflow, moves: now.moves },
      { onSuccess: () => setDraft(null) },
    );

  return (
    <div className="flex flex-col gap-8 px-8 pt-6 pb-8">
      <SettingsSegments />

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-title-sm">Workflow</h2>
          <p className="max-w-205 text-text-subtle">
            Open lets any status go to any other. Restricted allows only the moves below.
          </p>
        </div>
        <div role="radiogroup" aria-label="Workflow" className="flex gap-2">
          {(['open', 'restricted'] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={now.workflow === choice}
              onClick={() => chooseWorkflow(choice)}
              className={clsx(
                'flex h-7 items-center rounded-4 border px-[11px] text-body-sm-strong',
                now.workflow === choice
                  ? 'border-transparent bg-brand-100 text-brand-700'
                  : 'border-line text-text-subtle hover:bg-bg-hover',
              )}
            >
              {choice === 'open' ? 'Open' : 'Restricted'}
            </button>
          ))}
        </div>
      </section>

      {now.workflow === 'restricted' && (
        <section className="flex flex-col gap-3">
          <div className="flex max-w-205 items-end gap-4">
            <div className="flex flex-1 flex-col gap-1">
              <h2 className="text-title-sm">Moves</h2>
              <p className="text-text-subtle">
                A move is allowed only if it is in this list. The most exact move wins.
              </p>
            </div>
            <Button kind="secondary" icon={Plus} onClick={() => setAdding(true)}>
              Add move
            </Button>
          </div>
          <div className="max-w-205">
            <Table
              label="Moves"
              minWidth="min-w-160"
              head={
                <>
                  <Th className="w-36">From</Th>
                  <Th className="w-36">To</Th>
                  <Th className="w-40">Who</Th>
                  <Th>Must be filled in</Th>
                  <Th className="w-26">Subtasks</Th>
                  <Th className="w-14">
                    <span className="sr-only">Actions</span>
                  </Th>
                </>
              }
            >
              {now.moves.map((move) => {
                const to = statusAt(move.toStatusId);
                const from = move.fromStatusId === null ? null : statusAt(move.fromStatusId);
                const name = nameOf(move);
                return (
                  <tr key={name} className={rowStyle}>
                    <td className="px-4 py-2">
                      {from ? (
                        <StatusLabel status={from} />
                      ) : (
                        <span className="text-text-subtle">Any status</span>
                      )}
                    </td>
                    <td className="px-4 py-2">{to && <StatusLabel status={to} />}</td>
                    <td className="px-4 py-2">{whoName(move.who)}</td>
                    <td className="px-4 py-2">
                      {move.requiredFields.length === 0
                        ? '—'
                        : move.requiredFields.map(fieldName).join(', ')}
                    </td>
                    <td className="px-4 py-2">{move.subtasksDone ? 'All finished' : '—'}</td>
                    <td className="px-4 py-2 text-right">
                      <Menu
                        trigger={
                          <IconButton
                            icon={Ellipsis}
                            label={`Actions for ${labelOf(move, statuses)}`}
                          />
                        }
                        label={`Actions for ${labelOf(move, statuses)}`}
                        align="end"
                      >
                        <MenuHeading>{labelOf(move, statuses)}</MenuHeading>
                        <MenuItem icon={Pencil} onSelect={() => setEditing(name)}>
                          Change move
                        </MenuItem>
                        <MenuItem icon={Trash2} danger onSelect={() => removeMove(name)}>
                          Remove move
                        </MenuItem>
                      </Menu>
                    </td>
                  </tr>
                );
              })}
            </Table>
          </div>
          {now.moves.length === 0 && (
            <p className="text-body-sm text-text-subtle">
              A restricted workflow needs at least one move, or nothing can be moved at all.
            </p>
          )}
          {warnings.map((warning) => (
            <p key={warning} className="text-body-sm text-orange-600">
              {warning}
            </p>
          ))}
        </section>
      )}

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
            Everyone sees the workflow change at once. Issues never move on their own.
          </p>
        </div>
      </div>

      {(adding || editing !== null) && (
        <MoveDialog
          statuses={statuses}
          move={editing === null ? null : now.moves.find((item) => nameOf(item) === editing)!}
          taken={now.moves.filter((item) => nameOf(item) !== editing).map(nameOf)}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onSave={(move) => {
            putMove(editing, move);
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function labelOf(move: Move, statuses: Status[]) {
  const name = (id: string | null) =>
    id === null ? 'Any status' : (statuses.find((status) => status.id === id)?.name ?? '');
  return `${name(move.fromStatusId)} to ${name(move.toStatusId)}`;
}

function MoveDialog({
  statuses,
  move,
  taken,
  onClose,
  onSave,
}: {
  statuses: Status[];
  move: Move | null;
  /** The moves already in the list, so the same one isn't added twice. */
  taken: string[];
  onClose: () => void;
  onSave: (move: Move) => void;
}) {
  const [from, setFrom] = useState<string>(move ? (move.fromStatusId ?? anyStatus) : anyStatus);
  const [to, setTo] = useState<string>(move?.toStatusId ?? statuses[0]?.id ?? '');
  const [who, setWho] = useState<MoveWho>(move?.who ?? 'anyone');
  const [fields, setFields] = useState<MoveField[]>(move?.requiredFields ?? []);
  const [subtasks, setSubtasks] = useState(move?.subtasksDone ?? false);

  const fromStatusId = from === anyStatus ? null : from;
  const itself = fromStatusId === to;
  const already = taken.includes(`${fromStatusId ?? anyStatus}>${to}`);
  const wrong = itself
    ? 'A move can’t lead to the status it starts from.'
    : already
      ? 'That move is already in the list.'
      : undefined;

  return (
    <FormDialog
      open
      title={move ? 'Change move' : 'Add move'}
      submitLabel={move ? 'Save move' : 'Add move'}
      onClose={onClose}
      dirty
      error={wrong}
      submitDisabled={to === '' || itself || already}
      onSubmit={() =>
        onSave({
          fromStatusId,
          toStatusId: to,
          who,
          requiredFields: fields,
          subtasksDone: subtasks,
        })
      }
    >
      <Field label="From">
        {(control) => (
          <Select
            {...control}
            value={from}
            onChange={setFrom}
            options={[
              { value: anyStatus, label: 'Any status' },
              ...statuses.map((status) => ({ value: status.id, label: status.name })),
            ]}
          />
        )}
      </Field>
      <Field label="To">
        {(control) => (
          <Select
            {...control}
            value={to}
            onChange={setTo}
            options={statuses.map((status) => ({ value: status.id, label: status.name }))}
          />
        )}
      </Field>
      <Field label="Who">
        {(control) => <Select {...control} value={who} onChange={setWho} options={whoOptions} />}
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1 text-body-sm-strong text-text-subtle">Must be filled in</legend>
        {fieldOptions.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <Checkbox
              checked={fields.includes(option.value)}
              onChange={() =>
                setFields((was) =>
                  was.includes(option.value)
                    ? was.filter((field) => field !== option.value)
                    : [...was, option.value],
                )
              }
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2">
        <Checkbox checked={subtasks} onChange={() => setSubtasks((was) => !was)} />
        Every subtask must be finished
      </label>
    </FormDialog>
  );
}
