import { useState } from 'react';
import type { Move, MoveField, MoveWho } from '../../api/queries';
import { FormDialog } from '../../components/dialog';
import { Checkbox, Field, TextField } from '../../components/field';
import { Select } from '../../components/select';
import { whyNoMove, type DraftMove, type DraftStatus } from './draft';

/** Stands for "any status" in a list to choose from, where an empty value isn't allowed. */
const anyStatus = 'any';

export const whoOptions: { value: MoveWho; label: string }[] = [
  { value: 'anyone', label: 'Anyone who can change issues' },
  { value: 'assignee', label: 'The assignee' },
  { value: 'managers', label: 'Project managers only' },
];
export const whoName = (who: MoveWho) =>
  ({ anyone: 'Anyone', assignee: 'The assignee', managers: 'Project managers' })[who];

export const fieldOptions: { value: MoveField; label: string }[] = [
  { value: 'assignee', label: 'Assignee' },
  { value: 'points', label: 'Story points' },
  { value: 'estimate', label: 'Time estimate' },
  { value: 'due', label: 'Due date' },
  { value: 'description', label: 'Description' },
];
export const fieldName = (field: MoveField) =>
  fieldOptions.find((option) => option.value === field)!.label;

/** What a move asks for, apart from where it starts and ends. */
export type MoveRules = Pick<Move, 'who' | 'requiredFields' | 'subtasksDone'>;

export function MoveNameField({
  value,
  onChange,
}: {
  value: string;
  onChange: (name: string) => void;
}) {
  return (
    <TextField
      label="Name"
      autoComplete="off"
      value={value}
      maxLength={40}
      onChange={(event) => onChange(event.target.value)}
      hint="Optional. Shown on the arrow and in the status menu."
    />
  );
}

/** Who may make the move and what must be true first, for the dialog and the panel. */
export function MoveFields({
  rules,
  onChange,
}: {
  rules: MoveRules;
  onChange: (next: Partial<MoveRules>) => void;
}) {
  const { who, requiredFields, subtasksDone } = rules;
  return (
    <>
      <Field label="Who">
        {(control) => (
          <Select
            {...control}
            value={who}
            onChange={(next) => onChange({ who: next })}
            options={whoOptions}
          />
        )}
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1 text-body-sm-strong text-text-subtle">Must be filled in</legend>
        {fieldOptions.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <Checkbox
              checked={requiredFields.includes(option.value)}
              onChange={() =>
                onChange({
                  requiredFields: requiredFields.includes(option.value)
                    ? requiredFields.filter((field) => field !== option.value)
                    : [...requiredFields, option.value],
                })
              }
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2">
        <Checkbox
          checked={subtasksDone}
          onChange={() => onChange({ subtasksDone: !subtasksDone })}
        />
        Every subtask must be finished
      </label>
    </>
  );
}

export function MoveDialog({
  statuses,
  move,
  from: startFrom = null,
  to: startTo,
  taken,
  onClose,
  onSave,
}: {
  statuses: DraftStatus[];
  /** The move to change, or null to add one. */
  move: DraftMove | null;
  /** Where a new move starts and ends, when that is already known. Null is any status. */
  from?: string | null | undefined;
  to?: string | undefined;
  /** The moves already in the list, so the same one isn't added twice. */
  taken: string[];
  onClose: () => void;
  onSave: (move: DraftMove) => void;
}) {
  const [name, setName] = useState(move?.name ?? '');
  const [from, setFrom] = useState<string>((move ? move.fromStatusId : startFrom) ?? anyStatus);
  const [to, setTo] = useState<string>(move?.toStatusId ?? startTo ?? statuses[0]?.id ?? '');
  const [rules, setRules] = useState<MoveRules>({
    who: move?.who ?? 'anyone',
    requiredFields: move?.requiredFields ?? [],
    subtasksDone: move?.subtasksDone ?? false,
  });

  const fromStatusId = from === anyStatus ? null : from;
  const wrong = whyNoMove(fromStatusId, to, taken) ?? undefined;

  return (
    <FormDialog
      open
      title={move ? 'Change move' : 'Add move'}
      submitLabel={move ? 'Save move' : 'Add move'}
      onClose={onClose}
      dirty
      error={wrong}
      submitDisabled={to === '' || wrong !== undefined}
      onSubmit={() => onSave({ name: name.trim() || null, fromStatusId, toStatusId: to, ...rules })}
    >
      <MoveNameField value={name} onChange={setName} />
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
      <MoveFields rules={rules} onChange={(next) => setRules((was) => ({ ...was, ...next }))} />
    </FormDialog>
  );
}
