import clsx from 'clsx';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formErrors } from '../api/errors';
import {
  useAddress,
  useCreateProject,
  useStartDraft,
  useWorkspace,
  type DraftRequest,
} from '../api/queries';
import { FormDialog } from '../components/dialog';
import { Checkbox, controlStyle, Field, TextField } from '../components/field';
import { Select } from '../components/select';
import { useToast } from '../components/toast';
import { calendarDayFrom } from '../time';
import { DocumentPicker, useDocuments } from './drafts/files';
import { suggestKey } from './suggest-key';

type Way = 'empty' | 'documents';
const ways: { way: Way; label: string }[] = [
  { way: 'empty', label: 'Empty' },
  { way: 'documents', label: 'From documents' },
];
const lengths = ['1', '2', '3', '4'] as const;
type Weeks = (typeof lengths)[number];

/** The Monday after today. */
export const nextMonday = (today = new Date()) => calendarDayFrom((8 - today.getDay()) % 7 || 7);

export function CreateProject({ onClose, start = 'empty' }: { onClose: () => void; start?: Way }) {
  const { workspace } = useAddress();
  const { data: about } = useWorkspace();
  const [way, setWay] = useState<Way>(start);
  const [name, setName] = useState('');
  const [typedKey, setTypedKey] = useState<string | null>(null);
  const key = typedKey ?? suggestKey(name);
  const [weeks, setWeeks] = useState<Weeks>('2');
  const [startsOn, setStartsOn] = useState(nextMonday);
  const [typedPoints, setTypedPoints] = useState<string | null>(null);
  // 12 points a week until someone says what their team does.
  const points = typedPoints ?? String(12 * Number(weeks));
  const [sprints, setSprints] = useState(true);
  const [workflow, setWorkflow] = useState(true);
  const documents = useDocuments();
  const create = useCreateProject();
  const draft = useStartDraft();
  const navigate = useNavigate();
  const toast = useToast();
  const fromDocuments = way === 'documents';
  const { fields, form } = formErrors(fromDocuments ? draft.error : create.error, [
    'name',
    'key',
    'startsOn',
    'sprintPoints',
    'files',
  ]);
  const close = () => {
    documents.forget();
    onClose();
  };
  const ready = documents.files.flatMap(({ id }) => id ?? []);
  const reading = documents.files.some(({ state }) => state === 'reading');

  const createEmpty = () =>
    create.mutate(
      { name, key },
      {
        onSuccess: (project) => {
          close();
          toast({ title: 'Project created', detail: `${project.name} (${project.key})` });
          void navigate(`/w/${workspace}/${project.key}`);
        },
      },
    );
  const readAndDraft = () => {
    const body: DraftRequest = {
      name,
      key,
      files: ready,
      sprintWeeks: Number(weeks),
      startsOn,
      sprintPoints: Number(points),
      sprints,
      workflow,
    };
    draft.mutate(body, {
      onSuccess: ({ id }) => {
        onClose();
        // So that the same files can be tried again if something goes wrong.
        void navigate(`/w/${workspace}/projects/drafts/${id}`, { state: { again: body } });
      },
    });
  };
  return (
    <FormDialog
      open
      title="Create project"
      submitLabel={fromDocuments ? 'Read and draft' : 'Create project'}
      onClose={close}
      onSubmit={fromDocuments ? readAndDraft : createEmpty}
      busy={create.isPending || draft.isPending}
      submitDisabled={fromDocuments && (ready.length === 0 || reading)}
      error={form}
      dirty={documents.files.length > 0}
      width={fromDocuments ? 'wide' : 'medium'}
    >
      <div role="group" aria-label="Start with" className="flex flex-wrap gap-2">
        {ways.map((one) => (
          <button
            key={one.way}
            type="button"
            aria-pressed={way === one.way}
            onClick={() => setWay(one.way)}
            className={clsx(
              'flex h-7 items-center rounded-4 border px-[11px] text-body-sm-strong',
              way === one.way
                ? 'border-transparent bg-brand-100 text-brand-700'
                : 'border-line text-text-subtle hover:bg-bg-hover',
            )}
          >
            {one.label}
          </button>
        ))}
      </div>
      <div className={clsx('grid gap-4', fromDocuments && 'sm:grid-cols-2')}>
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
      </div>
      {fromDocuments && (
        <>
          <DocumentPicker documents={documents} error={fields.files} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Sprint length">
              {(control) => (
                <Select
                  {...control}
                  value={weeks}
                  onChange={setWeeks}
                  disabled={!sprints}
                  options={lengths.map((value) => ({
                    value,
                    label: value === '1' ? '1 week' : `${value} weeks`,
                  }))}
                />
              )}
            </Field>
            <Field label="First sprint starts" error={fields.startsOn}>
              {(control) => (
                <input
                  {...control}
                  type="date"
                  value={startsOn}
                  disabled={!sprints}
                  onChange={(event) => setStartsOn(event.target.value)}
                  className={controlStyle}
                />
              )}
            </Field>
            <TextField
              label="Points in a sprint, at most"
              inputMode="numeric"
              autoComplete="off"
              value={points}
              maxLength={3}
              disabled={!sprints}
              onChange={(event) => setTypedPoints(event.target.value.replace(/\D/g, ''))}
              error={fields.sprintPoints}
            />
          </div>
          <div role="group" aria-label="Draft these" className="flex flex-col gap-1">
            <span aria-hidden className="text-body-sm-strong text-text-subtle">
              Draft these
            </span>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <label className="flex items-center gap-2">
                <Checkbox checked disabled onChange={() => undefined} />
                Epics and issues
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={sprints} onChange={() => setSprints(!sprints)} />
                Sprints
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={workflow} onChange={() => setWorkflow(!workflow)} />
                Workflow
              </label>
            </div>
          </div>
          <p className="text-body-sm text-text-subtle">
            {about?.ai
              ? 'Only the parts that describe work go to the AI, through OpenRouter.'
              : 'AI is off, so Kaj makes an issue of each sentence that asks for something.'}{' '}
            Kaj doesn’t keep the files. You see the whole draft before anything is created.
          </p>
        </>
      )}
    </FormDialog>
  );
}
