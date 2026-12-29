import { useState } from 'react';
import type { StatusCategory } from '../api/queries';
import { FormDialog } from './dialog';
import { Field, TextField } from './field';
import { Select } from './select';

/* Adding, renaming and removing a status, shared by the board settings and the workflow. */

export const categories: { value: StatusCategory; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'active', label: 'In progress' },
  { value: 'done', label: 'Done' },
];
export const categoryName = (category: StatusCategory) =>
  categories.find((item) => item.value === category)!.label;

/**
 * A project keeps at least one To do and one Done status, so the last of either can't go. The
 * server refuses it too; saying so here means nobody chooses where the issues go for nothing.
 */
export function whyLastStays(
  category: StatusCategory,
  others: { category: StatusCategory }[],
): string | null {
  if (category === 'active' || others.some((other) => other.category === category)) return null;
  return `A project keeps at least one ${categoryName(category)} status.`;
}

export function AddStatus({
  hint,
  taken,
  onClose,
  onAdd,
}: {
  /** Where the new status will show. */
  hint: string;
  /** The names in use. Claude finds a status by its name, so no two may be alike. */
  taken: string[];
  onClose: () => void;
  onAdd: (name: string, category: StatusCategory) => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<StatusCategory>('active');
  const trimmed = name.trim();
  const same = taken.find((other) => other.trim().toLowerCase() === trimmed.toLowerCase());
  const used = trimmed !== '' && same !== undefined;
  return (
    <FormDialog
      open
      title="Add status"
      submitLabel="Add status"
      onClose={onClose}
      dirty={trimmed !== ''}
      submitDisabled={trimmed === '' || used}
      onSubmit={() => onAdd(trimmed, category)}
    >
      <TextField
        label="Name"
        autoComplete="off"
        value={name}
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
        hint={hint}
        error={used ? `There is already a status called ${same.trim()}.` : undefined}
      />
      <Field label="Category">
        {(control) => (
          <Select {...control} value={category} onChange={setCategory} options={categories} />
        )}
      </Field>
    </FormDialog>
  );
}

export function RenameDialog({
  what,
  name,
  hint,
  onClose,
  onSave,
}: {
  what: 'status' | 'column';
  name: string;
  /** When the new name takes effect. */
  hint: string;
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
        hint={hint}
      />
    </FormDialog>
  );
}

export function RemoveStatus({
  status,
  others,
  onClose,
  onRemove,
}: {
  status: { name: string; issues: number; rules?: string[] };
  others: { id: string; name: string; category: StatusCategory }[];
  onClose: () => void;
  onRemove: (moveTo: string) => void;
}) {
  const [moveTo, setMoveTo] = useState(others[0]?.id ?? '');
  const count = status.issues;
  const rules = status.rules ?? [];
  return (
    <FormDialog
      open
      title={`Remove ${status.name}?`}
      submitLabel="Remove status"
      onClose={onClose}
      onSubmit={() => moveTo && onRemove(moveTo)}
    >
      {rules.length > 0 && (
        <p>
          {rules.length === 1 ? 'A rule uses' : `${rules.length} rules use`} {status.name}, and{' '}
          {rules.length === 1 ? 'pauses' : 'pause'} when you save:{' '}
          {rules.map((rule) => `“${rule}”`).join(', ')}.
        </p>
      )}
      <p>
        {count === 0
          ? rules.length > 0
            ? `No issues are in ${status.name} now.`
            : `Issues from a status you removed were going to ${status.name}.`
          : `${count === 1 ? '1 issue is' : `${count} issues are`} in ${status.name}.`}{' '}
        Choose where they go. Archived issues move too.
      </p>
      <Field label="Move them to">
        {(control) => (
          <Select
            {...control}
            value={moveTo}
            onChange={setMoveTo}
            options={others.map((other) => ({
              value: other.id,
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
