import clsx from 'clsx';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { formErrors } from '../../api/errors';
import { sayBytes } from '../../api/files';
import {
  useDiscardImport,
  useImport,
  useSendProject,
  useStartImport,
  type ImportPreview,
  type ProjectImport,
} from '../../api/moves';
import { keys, useAddress, useMembers, useWorkspace } from '../../api/queries';
import { Button } from '../../components/button';
import { TextField } from '../../components/field';
import { Avatar } from '../../components/identity';
import { ErrorNote, LoadProblem, PageNote } from '../../components/notes';
import { AdminNeeded } from '../../components/role-needed';
import { Select } from '../../components/select';
import { count } from '../../components/sprint';
import { rowStyle, Table, Th } from '../../components/table';
import { useToast } from '../../components/toast';
import { useQueryClient } from '@tanstack/react-query';
import { useTitle } from '../../use-title';
import { firstChoices, nobody, sayContents, twice } from './words';

/* A project from another workspace: choose its file, see what is in it, and then import it. */

export function ImportPage() {
  const { import: id } = useParams();
  const { workspace: slug } = useAddress();
  const { data: workspace } = useWorkspace();
  useTitle('Import project', workspace?.name);
  if (!workspace) return null;
  if (!workspace.permissions.includes('project.import'))
    return <AdminNeeded workspace={workspace} />;
  return (
    <div className="flex max-w-240 flex-col gap-6 p-8">
      <div className="flex flex-col gap-2">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-text-subtle">
          <Link to={`/w/${slug}/projects`} className="rounded-4 hover:underline">
            Projects
          </Link>
          <ChevronRight size={16} aria-hidden />
        </nav>
        <h1 className="text-title-lg">Import project</h1>
      </div>
      {id ? <Sent key={id} id={id} /> : <ChooseFile workspaceName={workspace.name} />}
    </div>
  );
}

function ChooseFile({ workspaceName }: { workspaceName: string }) {
  const { workspace } = useAddress();
  const send = useSendProject();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const choose = (file: File | undefined) => {
    if (!file || send.isPending) return;
    send.mutate(file, {
      onSuccess: ({ id }) => void navigate(`/w/${workspace}/projects/import/${id}`),
    });
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    choose(event.dataTransfer.files[0]);
  };
  const percent = Math.round(send.sent * 100);
  return (
    <>
      <p className="max-w-160 text-text-subtle">
        In the other workspace, an admin opens the project, then Project actions, Export project.
        Choose that file here to bring the project into {workspaceName}. You see what is in it
        first.
      </p>
      <div
        data-drop
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={clsx(
          'flex min-h-32 flex-col items-center justify-center gap-2 rounded-8 px-4 py-6',
          over ? 'bg-brand-50 inset-ring-2 inset-ring-brand-600' : 'bg-bg-sunken',
        )}
      >
        {send.isPending ? (
          <>
            <span role="status">{percent < 100 ? 'Sending the file' : 'Reading the file'}</span>
            <progress
              aria-label="Sent"
              value={percent}
              max={100}
              className="h-1.5 w-60 appearance-none overflow-hidden rounded-full bg-bg-neutral [&::-moz-progress-bar]:bg-brand-600 [&::-webkit-progress-bar]:bg-bg-neutral [&::-webkit-progress-value]:bg-brand-600"
            />
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span>Drop the file here, or</span>
            <Button kind="secondary" onClick={() => input.current?.click()}>
              Choose file
            </Button>
          </div>
        )}
        <input
          ref={input}
          type="file"
          accept=".zip"
          aria-label="Choose a project file"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            choose(event.target.files?.[0]);
            // Or choosing the same file again would change nothing.
            event.target.value = '';
          }}
        />
      </div>
      {send.error && <ErrorNote>{send.error.message}</ErrorNote>}
    </>
  );
}

function Sent({ id }: { id: string }) {
  const { workspace } = useAddress();
  const found = useImport(id);
  const client = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const done = found.data?.state === 'done' ? found.data.project : null;
  const name = found.data?.preview?.name;
  const told = useRef(false);
  useEffect(() => {
    if (!done || told.current) return;
    told.current = true;
    void client.invalidateQueries({ queryKey: keys.projects(workspace) });
    void client.invalidateQueries({ queryKey: keys.members(workspace) });
    toast({ title: 'Project imported', detail: `${name} (${done})` });
    void navigate(`/w/${workspace}/${done}`, { replace: true });
  }, [done, name, client, navigate, toast, workspace]);

  const again = (
    <Button onClick={() => void navigate(`/w/${workspace}/projects/import`)}>
      Choose another file
    </Button>
  );
  if (found.error && !found.data) {
    return found.error instanceof ApiError && found.error.status === 404 ? (
      <PageNote title="This file isn’t here any more" action={again}>
        A project file is kept for a day, for the admin who chose it.
      </PageNote>
    ) : (
      <LoadProblem error={found.error} retry={() => void found.refetch()} />
    );
  }
  if (!found.data || done) return null;
  const { state, problem, preview } = found.data;
  if (state === 'failed' || !preview) {
    return (
      <PageNote title="This project can’t be imported" action={again}>
        {problem ?? 'The file didn’t arrive. Choose it again.'} Nothing was changed.
      </PageNote>
    );
  }
  return <Preview found={found.data} preview={preview} />;
}

function Preview({ found, preview }: { found: ProjectImport; preview: ImportPreview }) {
  const { workspace } = useAddress();
  const members = useMembers();
  const start = useStartImport(found.id);
  const discard = useDiscardImport();
  const navigate = useNavigate();
  const [name, setName] = useState(preview.name);
  const [key, setKey] = useState(preview.keyTaken ? '' : preview.key);
  const [chosen, setChosen] = useState(() => firstChoices(preview.people));
  const { fields, form } = formErrors(start.error, ['name', 'key']);
  const busy = start.isPending || found.state === 'importing';
  const same = twice(chosen);
  const people = (members.data ?? []).map((member) => ({
    value: member.id,
    label: member.placeholder ? `${member.name} (not here yet)` : member.name,
  }));
  const options = [{ value: nobody, label: 'Not here yet' }, ...people];
  const missing = preview.people.filter((person) => chosen[person.id] === nobody).length;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || same) return;
    start.mutate({
      name,
      key,
      people: Object.fromEntries(Object.entries(chosen).filter(([, person]) => person !== nobody)),
    });
  };
  const { leftOut } = preview.files;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <section aria-label="What is in the file" className="flex flex-col gap-1">
        <h2 className="text-title-sm">
          {preview.name} ({preview.key})
        </h2>
        <p>{sayContents(preview.counts)}</p>
        {preview.files.count > 0 && (
          <p className="text-text-subtle">
            {count(preview.files.count, 'attached file')}, {sayBytes(preview.files.bytes)}
          </p>
        )}
        {leftOut > 0 && (
          <p className="flex items-center gap-2 text-text-subtle">
            <TriangleAlert size={16} aria-hidden className="shrink-0" />
            {count(leftOut, 'attached file')} can’t come along, because{' '}
            {preview.files.count === 0 && leftOut === 1 ? 'it is' : 'they are'} not in the file or
            this Kaj has nowhere to keep files.
          </p>
        )}
        {preview.counts.rules > 0 && (
          <p className="text-text-subtle">
            Rules arrive turned off. Check them, then turn them on.
          </p>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
        <TextField
          label="Name"
          autoComplete="off"
          value={name}
          maxLength={80}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
          error={fields.name}
        />
        <TextField
          label="Key"
          autoComplete="off"
          value={key}
          maxLength={10}
          disabled={busy}
          onChange={(event) => setKey(event.target.value.toUpperCase())}
          error={fields.key}
        />
      </div>
      <p className="-mt-4 text-body-sm text-text-subtle">
        {preview.keyTaken
          ? `${preview.key} is already used here, so choose another key. Branches and pull requests that name ${preview.key} won’t link to it.`
          : `Issues keep their numbers, such as ${preview.key}-1. Keep the key too if you can, because branches and pull requests use it.`}
      </p>

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-title-sm">Who they are here</h2>
          <p className="text-text-subtle">
            Someone who isn’t here yet keeps their issues, comments and time under their name. When
            they join, say who they are on the People page.
          </p>
        </div>
        <Table
          label="People in the file"
          head={
            <>
              <Th>In the file</Th>
              <Th className="w-[150px]">Assigned</Th>
              <Th className="w-[280px]">Here</Th>
            </>
          }
        >
          {preview.people.map((person) => (
            <tr key={person.id} className={`${rowStyle} h-15`}>
              <td className="px-4">
                <div className="flex items-center gap-3">
                  <Avatar id={person.id} name={person.name} size={32} />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-body-md-strong">{person.name}</span>
                    <span className="truncate text-body-sm text-text-subtle">{person.email}</span>
                  </div>
                </div>
              </td>
              <td className="px-4 text-text-subtle tabular-nums">
                {count(person.issues, 'issue')}
              </td>
              <td className="px-4">
                <Select
                  look="compact"
                  className="w-full text-left"
                  aria-label={`${person.name} here`}
                  value={chosen[person.id] ?? nobody}
                  options={options}
                  disabled={busy}
                  onChange={(value) => setChosen({ ...chosen, [person.id]: value })}
                />
              </td>
            </tr>
          ))}
        </Table>
        <p className="text-text-subtle">
          {missing === 0
            ? 'Everyone in the file is here.'
            : `${count(missing, 'person').replace('persons', 'people')} not here yet. Nobody gets an email.`}
        </p>
      </section>

      {same && <ErrorNote>Two people of the file can’t be the same person here.</ErrorNote>}
      {(form ?? found.problem) && <ErrorNote>{form ?? found.problem}</ErrorNote>}
      <div className="flex items-center gap-2 border-t border-line pt-4">
        <Button type="submit" busy={busy} disabled={same || !members.data}>
          Import project
        </Button>
        <Button
          kind="subtle"
          disabled={busy}
          onClick={() =>
            discard.mutate(found.id, { onSettled: () => void navigate(`/w/${workspace}/projects`) })
          }
        >
          Cancel
        </Button>
        <span role="status" className="text-text-subtle">
          {found.state === 'importing' && 'Importing. You can leave this page.'}
        </span>
      </div>
    </form>
  );
}
