import { ChevronDown } from 'lucide-react';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { formErrors } from '../../api/errors';
import {
  useAddress,
  useCreateDrafted,
  useDiscardDraft,
  useDraft,
  useSaveDraftChoices,
  useStartDraft,
  type DraftChoices,
  type DraftedProject,
  type DraftRequest,
  type ProjectDraft,
} from '../../api/queries';
import { Button } from '../../components/button';
import { FormDialog } from '../../components/dialog';
import { TextField } from '../../components/field';
import { Count, TextLabel } from '../../components/issue';
import { ErrorNote, LoadProblem, PageNote } from '../../components/notes';
import { count } from '../../components/sprint';
import { useToast } from '../../components/toast';
import { useLayout } from '../../layout/app-layout';
import { calendarDate } from '../../time';
import { useTitle } from '../../use-title';
import { TicketRow } from './ticket';
import { Beside } from './beside';
import { choose, kept, sayFrom, sayKept, sayWithoutText, type Ticket } from './words';

/* A project drafted from documents, before it exists. Screen 51. */

export function DraftPage() {
  const { draft: id = '' } = useParams();
  const { workspace } = useAddress();
  const found = useDraft(id);
  const { createProject } = useLayout();
  useTitle(found.data?.name ?? 'Draft', 'Draft');
  if (found.error && !found.data) {
    return found.error instanceof ApiError && found.error.status === 404 ? (
      <PageNote
        title="This draft isn’t here any more"
        action={<Button onClick={createProject}>Create project</Button>}
      >
        A draft is kept for 7 days, for the person who made it, until the project is created.
      </PageNote>
    ) : (
      <LoadProblem error={found.error} retry={() => void found.refetch()} />
    );
  }
  if (!found.data) return null;
  const { data } = found;
  if (data.state === 'reading') return <Reading key={id} draft={data} />;
  if (data.state === 'failed' || !data.draft) return <Failed key={id} draft={data} />;
  return <Review key={`${workspace} ${id}`} row={data} draft={data.draft} />;
}

/** Goes back to all projects once it is discarded. */
function useDiscard(id: string) {
  const { workspace } = useAddress();
  const navigate = useNavigate();
  const toast = useToast();
  const discard = useDiscardDraft();
  return {
    busy: discard.isPending,
    run: () =>
      discard.mutate(id, {
        onSuccess: () => {
          toast({ title: 'Draft discarded', brief: true });
          void navigate(`/w/${workspace}/projects`, { replace: true });
        },
        onError: (error) =>
          toast({ title: 'The draft is still there', detail: error.message, problem: true }),
      }),
  };
}

function Reading({ draft: { id, name, progress } }: { draft: ProjectDraft }) {
  const discard = useDiscard(id);
  const part = progress && progress.of > 0 ? progress.done / progress.of : 0;
  return (
    <div className="mx-auto flex max-w-110 flex-col items-center gap-3 px-8 py-20 text-center">
      <h1 className="text-title-md">Kaj is reading your documents</h1>
      <p className="text-text-subtle">
        This takes less than a minute for most. You can leave this page: the draft of {name} waits
        for you in All projects.
      </p>
      <div
        role="progressbar"
        aria-label="Reading the documents"
        aria-valuemin={0}
        aria-valuemax={progress?.of ?? 1}
        aria-valuenow={progress?.done ?? 0}
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-bg-neutral"
      >
        <div
          className="h-full rounded-full bg-brand-600 transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${Math.max(4, part * 100)}%` }}
        />
      </div>
      <Button kind="subtle" busy={discard.busy} onClick={discard.run}>
        Discard
      </Button>
    </div>
  );
}

function Failed({ draft: { id, problem } }: { draft: ProjectDraft }) {
  const { workspace } = useAddress();
  const { createProject } = useLayout();
  const again = (useLocation().state as { again?: DraftRequest } | null)?.again;
  const start = useStartDraft();
  const navigate = useNavigate();
  const discard = useDiscard(id);
  return (
    <PageNote
      title="Kaj couldn’t draft this project"
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button kind="subtle" busy={discard.busy} onClick={discard.run}>
            Discard
          </Button>
          {again ? (
            <Button
              busy={start.isPending}
              onClick={() =>
                start.mutate(again, {
                  onSuccess: (next) =>
                    void navigate(`/w/${workspace}/projects/drafts/${next.id}`, {
                      replace: true,
                      state: { again },
                    }),
                })
              }
            >
              Try again
            </Button>
          ) : (
            <Button onClick={createProject}>Create project</Button>
          )}
        </div>
      }
    >
      {start.error?.message ?? problem}
    </PageNote>
  );
}

/** Keeps what the person chose, a moment after the last change and when they leave the page. */
function useChoices(row: ProjectDraft) {
  const [choices, setChoices] = useState(row.choices);
  const { mutate, error } = useSaveDraftChoices(row.id);
  const waiting = useRef<DraftChoices | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useRef(() => undefined as void);
  useEffect(() => {
    save.current = () => {
      clearTimeout(timer.current);
      if (waiting.current) mutate(waiting.current);
      waiting.current = null;
    };
  }, [mutate]);
  useEffect(() => () => save.current(), []);
  const change = (next: DraftChoices) => {
    setChoices(next);
    waiting.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save.current(), 400);
  };
  /** Nothing is left to save once the draft is a project. */
  const stop = () => {
    clearTimeout(timer.current);
    waiting.current = null;
  };
  return { choices, change, stop, error };
}

function Review({ row, draft }: { row: ProjectDraft; draft: DraftedProject }) {
  const { workspace } = useAddress();
  const navigate = useNavigate();
  const toast = useToast();
  const { choices, change, stop, error } = useChoices(row);
  const create = useCreateDrafted(row.id);
  const discard = useDiscard(row.id);
  const [otherKey, setOtherKey] = useState(false);
  const now = kept(draft, choices);
  const run = (names: { name?: string; key?: string } = {}) =>
    create.mutate(
      { ...choices, ...names },
      {
        onSuccess: (project) => {
          stop();
          toast({
            title: 'Project created',
            detail: `${project.name} (${project.key}), ${count(project.issues, 'issue')}`,
          });
          // No sprint is started yet, so the board is empty and the backlog isn't.
          void navigate(`/w/${workspace}/${project.key}/backlog`, { replace: true });
        },
        onError: (problem) => {
          if (problem instanceof ApiError && problem.code === 'key_taken') setOtherKey(true);
        },
      },
    );
  const added = draft.leftOut.filter(({ id }) => choices.added.includes(id));
  const waiting = [...draft.tickets.filter(({ sprint }) => sprint === null), ...added];
  const names = new Map(draft.epics.map(({ id, name }) => [id, name]));
  const list = (tickets: Ticket[]) => ({
    tickets,
    names,
    documents: draft.documents,
    choices,
    onTick: (id: string) =>
      change(
        id.startsWith('l') && choices.added.includes(id)
          ? choose.add(choices, id)
          : choose.tick(choices, id),
      ),
  });
  return (
    <div className="flex flex-col gap-5 p-8">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-title-lg wrap-anywhere">{row.name}</h1>
            <span className="text-text-subtle">{row.key}</span>
            <TextLabel>Draft</TextLabel>
          </div>
          <p className="text-text-subtle">
            {sayFrom(draft)} Nothing exists until you choose Create project.
          </p>
        </div>
        <Button kind="subtle" busy={discard.busy} onClick={discard.run}>
          Discard
        </Button>
        <Button busy={create.isPending} disabled={now.issues === 0} onClick={() => run()}>
          Create project
        </Button>
      </div>
      {create.error && !otherKey && <ErrorNote>{create.error.message}</ErrorNote>}
      {error && <ErrorNote>Your last choices weren’t saved. {error.message}</ErrorNote>}
      {sayWithoutText(draft.documents).map((sentence) => (
        <p key={sentence} className="rounded-6 bg-bg-sunken px-3 py-2">
          {sentence}
        </p>
      ))}
      <div className="flex flex-col gap-8 xl:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-baseline gap-x-4">
            <h2 className="flex-1 text-title-sm">{sayKept(now)}</h2>
            <p role="status" className="sr-only">
              {sayKept(now)}
            </p>
            {draft.byAi && (
              <p className="text-body-sm text-text-subtle">Points are a first guess</p>
            )}
          </div>
          {draft.sprints.map(({ id, name, startsOn, endsOn }, index) => (
            <Part
              key={id}
              name={name}
              about={`${calendarDate(startsOn)} to ${calendarDate(endsOn)}`}
              open={index < 2}
              {...list(draft.tickets.filter(({ sprint }) => sprint === id))}
            />
          ))}
          {waiting.length > 0 && (
            <Part
              name="Backlog"
              about={draft.sprints.length > 0 ? 'In no sprint' : ''}
              open
              {...list(waiting)}
            />
          )}
        </div>
        <Beside draft={draft} choices={choices} onChange={change} />
      </div>
      {otherKey && (
        <OtherKey
          name={row.name}
          taken={create.variables?.key ?? row.key}
          error={create.error}
          busy={create.isPending}
          onClose={() => setOtherKey(false)}
          onSubmit={(key) => run({ key })}
        />
      )}
    </div>
  );
}

/** Someone used the key since the draft was made. */
function OtherKey({
  name,
  taken,
  error,
  busy,
  onClose,
  onSubmit,
}: {
  name: string;
  taken: string;
  error: Error | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (key: string) => void;
}) {
  const [key, setKey] = useState('');
  const { fields, form } = formErrors(error, ['key']);
  return (
    <FormDialog
      open
      title="Choose another key"
      description={`${taken} was taken while ${name} was a draft.`}
      submitLabel="Create project"
      onClose={onClose}
      onSubmit={() => onSubmit(key)}
      busy={busy}
      submitDisabled={key.length < 2}
      error={form}
    >
      <TextField
        label="Key"
        autoComplete="off"
        spellCheck={false}
        value={key}
        maxLength={10}
        onChange={(event) => setKey(event.target.value.toUpperCase())}
        error={key === '' || key === taken ? fields.key : undefined}
      />
    </FormDialog>
  );
}

const shownAtFirst = 5;

/** A sprint or the backlog, with its issues. Long ones show their first five until asked. */
function Part({
  name,
  about,
  open: startsOpen,
  tickets,
  choices,
  ...rest
}: {
  name: string;
  about: string;
  open: boolean;
  tickets: Ticket[];
  names: Map<string, string>;
  documents: DraftedProject['documents'];
  choices: DraftChoices;
  onTick: (id: string) => void;
}) {
  const [open, setOpen] = useState(startsOpen);
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const ticked = tickets.filter(({ id }) => !choices.unticked.includes(id));
  const points = ticked.reduce((sum, one) => sum + (one.points ?? 0), 0);
  // One hidden row would take the same place as the button that shows it.
  const shown =
    all || tickets.length <= shownAtFirst + 1 ? tickets : tickets.slice(0, shownAtFirst);
  return (
    <section aria-label={name} className="flex flex-col gap-2 rounded-8 bg-bg-sunken p-2">
      <div className="flex min-h-8 items-center gap-2 px-1">
        <h3 className="flex min-w-0 text-body-md-strong">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex min-w-0 items-center gap-2 rounded-4"
          >
            <ChevronDown
              size={16}
              aria-hidden
              className={clsx('shrink-0 text-text-subtle', !open && '-rotate-90')}
            />
            <span className="truncate">{name}</span>
          </button>
        </h3>
        <p className="min-w-0 flex-1 truncate text-body-sm text-text-subtle">
          {[about, count(ticked.length, 'issue')].filter((part) => part !== '').join(', ')}
        </p>
        {points > 0 && <Count label={points === 1 ? 'point' : 'points'}>{points}</Count>}
      </div>
      {open && (
        <>
          <ul
            ref={list}
            aria-label={`Issues in ${name}`}
            className="flex flex-col rounded-6 bg-bg-raised shadow-raised"
          >
            {shown.map((ticket) => (
              <TicketRow
                key={ticket.id}
                ticket={ticket}
                ticked={!choices.unticked.includes(ticket.id)}
                epic={ticket.epic === null ? null : (rest.names.get(ticket.epic) ?? null)}
                documents={rest.documents}
                onTick={() => rest.onTick(ticket.id)}
              />
            ))}
          </ul>
          {shown.length < tickets.length && (
            <button
              type="button"
              onClick={() => {
                setAll(true);
                // The button goes away, so the keyboard goes on with the first new row.
                requestAnimationFrame(() =>
                  list.current?.children[shownAtFirst]?.querySelector('input')?.focus(),
                );
              }}
              className="flex h-7 items-center self-start rounded-6 px-2 text-text-subtle hover:bg-bg-neutral"
            >
              Show {tickets.length - shown.length} more
              <span className="sr-only"> in {name}</span>
            </button>
          )}
        </>
      )}
    </section>
  );
}
