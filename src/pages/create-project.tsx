import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formErrors } from '../api/errors';
import { useAddress, useCreateProject } from '../api/queries';
import { FormDialog } from '../components/dialog';
import { TextField } from '../components/field';
import { useToast } from '../components/toast';
import { suggestKey } from './suggest-key';

export function CreateProject({ onClose }: { onClose: () => void }) {
  const { workspace } = useAddress();
  const [name, setName] = useState('');
  const [typedKey, setTypedKey] = useState<string | null>(null);
  const key = typedKey ?? suggestKey(name);
  const create = useCreateProject();
  const navigate = useNavigate();
  const toast = useToast();
  const { fields, form } = formErrors(create.error, ['name', 'key']);
  const submit = () =>
    create.mutate(
      { name, key },
      {
        onSuccess: (project) => {
          onClose();
          toast({ title: 'Project created', detail: `${project.name} (${project.key})` });
          void navigate(`/w/${workspace}/${project.key}`);
        },
      },
    );
  return (
    <FormDialog
      open
      title="Create project"
      submitLabel="Create project"
      onClose={onClose}
      onSubmit={submit}
      busy={create.isPending}
      error={form}
    >
      <TextField
        label="Name"
        autoComplete="off"
        value={name}
        maxLength={80}
        onChange={(event) => setName(event.target.value)}
        error={fields.name}
      />
      <TextField
        label="Key"
        autoComplete="off"
        spellCheck={false}
        value={key}
        maxLength={10}
        onChange={(event) => setTypedKey(event.target.value.toUpperCase())}
        error={fields.key}
        hint={`Starts every issue number, such as ${key.length > 1 ? key : 'MED'}-42. It can't change later.`}
      />
    </FormDialog>
  );
}
