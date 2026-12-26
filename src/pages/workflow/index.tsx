import clsx from 'clsx';
import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useBlocker, useSearchParams } from 'react-router';
import { ApiError } from '../../api/client';
import { useSaveWorkflow, useWorkflow, type WorkflowSettings } from '../../api/queries';
import { Button } from '../../components/button';
import { FormDialog } from '../../components/dialog';
import { ErrorNote, LoadProblem } from '../../components/notes';
import { RoleNeeded } from '../../components/role-needed';
import { AddStatus, RemoveStatus } from '../../components/status-dialogs';
import { useToast } from '../../components/toast';
import { useTitle } from '../../use-title';
import { useCurrentProject } from '../project';
import { SettingsSegments } from '../time-settings';
import { arrange, type Point } from './arrange';
import { MoveDialog } from './dialogs';
import {
  addStatus,
  asksWhereTo,
  bodyOf,
  canConnect,
  chooseWorkflow,
  moveId,
  newId,
  placeStatuses,
  problemsFor,
  putMove,
  removeMove,
  removeStatus,
  warningsFor,
  whyItStays,
  type Draft,
  type DraftMove,
} from './draft';
import { focusSoon } from './focus';
import { MovesList, StatusesList } from './list';
import { MovePanel, StatusPanel } from './panel';
import { beside, keepPlaces } from './places';
import type { Selected } from './shared';
import { Changes, Toolbar, Warnings, type View } from './toolbar';
import { useDraft, type Edit } from './use-draft';

// Only this page draws, so the others don't have to load what it takes.
const Canvas = lazy(() => import('./canvas'));

type Asking =
  | { what: 'add status'; from?: string; at?: Point }
  | { what: 'add move'; from: string | null }
  | { what: 'change move'; id: string }
  | { what: 'remove status'; id: string }
  | { what: 'discard' }
  | null;

/** The server's answer can take away what an open dialog is about. */
function isStillThere(asking: NonNullable<Asking>, { statuses, moves }: Draft): boolean {
  const hasStatus = (id: string) => statuses.some((status) => status.id === id);
  switch (asking.what) {
    case 'change move':
      return moves.some((move) => moveId(move) === asking.id);
    case 'remove status':
      return hasStatus(asking.id);
    case 'discard':
      return true;
    default:
      return !asking.from || hasStatus(asking.from);
  }
}

const plainMove = (fromStatusId: string | null, toStatusId: string): DraftMove => ({
  name: null,
  fromStatusId,
  toStatusId,
  who: 'anyone',
  requiredFields: [],
  subtasksDone: false,
});

/** Keys belong to a dialog or a list while one is open, and to a field while someone types in it. */
const isBusyWith = (target: EventTarget | null) =>
  document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]') !== null ||
  (target instanceof HTMLElement &&
    target.matches('input:not([type="checkbox"]), textarea, [contenteditable]'));

export function WorkflowPage() {
  const project = useCurrentProject();
  useTitle('Workflow', project.name);
  const settings = useWorkflow();
  if (!project.permissions.includes('project.settings')) {
    return <RoleNeeded role="project manager" page="Settings" />;
  }
  if (settings.error && !settings.data) {
    return <LoadProblem error={settings.error} retry={() => void settings.refetch()} />;
  }
  return settings.data ? (
    <Editor key={project.key} settings={settings.data} onOutdated={() => void settings.refetch()} />
  ) : null;
}

function Editor({
  settings,
  onOutdated,
}: {
  settings: WorkflowSettings;
  /** Someone else saved first, so there is a newer version to get. */
  onOutdated: () => void;
}) {
  const save = useSaveWorkflow();
  // Not save.isPending, which comes a moment later: a key could still slip in between.
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const { draft, base, changed, canUndo, canRedo, ...edits } = useDraft(settings);
  const [search, setSearch] = useSearchParams();
  // On a phone the drawing is too small to start with.
  const [usual] = useState<View>(() => (window.innerWidth < 768 ? 'list' : 'diagram'));
  const given = search.get('view');
  const view: View = given === 'list' || given === 'diagram' ? given : usual;
  const [chosen, setChosen] = useState<Selected>(null);
  const [asked, setAsked] = useState<Asking>(null);
  const asking = asked && isStillThere(asked, draft) ? asked : null;
  const [fullScreen, setFullScreen] = useState(false);
  const [stopped, setStopped] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);

  // An undo can take away what was selected.
  const status = draft.statuses.find(({ id }) => chosen?.kind === 'status' && id === chosen.id);
  const move =
    draft.workflow === 'restricted'
      ? draft.moves.find((item) => chosen?.kind === 'move' && moveId(item) === chosen.id)
      : undefined;
  const selected = view === 'diagram' && (status || move) ? chosen : null;
  const warnings = useMemo(() => warningsFor(draft), [draft]);
  const problems = useMemo(() => problemsFor(draft), [draft]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      changed && currentLocation.pathname !== nextLocation.pathname,
  );
  // They chose to leave while a save was running, and now there is nothing left to lose.
  useEffect(() => {
    if (blocker.state === 'blocked' && !changed) blocker.proceed();
  }, [blocker, changed]);
  useEffect(() => {
    if (!changed) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [changed]);

  const open = draft.workflow === 'open';
  const filling = fullScreen && view === 'diagram';

  // In full screen, what is behind can't be reached with the Tab key.
  useEffect(() => {
    if (!filling) return;
    const hidden: Element[] = [];
    const root = document.getElementById('root');
    for (let at: Element = page.current!; at.parentElement && at.parentElement !== root;) {
      for (const beside of at.parentElement.children) {
        if (beside === at || beside.hasAttribute('inert')) continue;
        beside.setAttribute('inert', '');
        hidden.push(beside);
      }
      at = at.parentElement;
    }
    return () => hidden.forEach((element) => element.removeAttribute('inert'));
  }, [filling]);

  const forget = () => {
    // The old message doesn't belong to what they are editing now.
    if (save.error) save.reset();
    setStopped(null);
  };
  /** A save that succeeds replaces the draft, so what is changed while it runs would be lost. */
  const unlessSaving = (run: () => void) => {
    if (!saving) run();
  };
  const change = (run: () => void) =>
    unlessSaving(() => {
      forget();
      run();
    });
  /** On the canvas nothing moves unless someone moves it, so places are kept from the first change. */
  const edit: Edit = (next, group, after) =>
    change(() => {
      edits.edit((now) => {
        const then = next(now);
        return then === now || view !== 'diagram' ? then : keepPlaces(now, then);
      }, group);
      after?.();
    });
  const ask = (next: Asking) => unlessSaving(() => setAsked(next));

  // ---- Focus ----

  const find = (what: string) => page.current?.querySelector<HTMLElement>(what);
  const canvas = () => find('[data-canvas]');
  const rowOf = (id: string) => find(`[data-row="${CSS.escape(id)}"] button`);
  const drawnAs = ({ kind, id }: NonNullable<Selected>) =>
    find(`.react-flow__${kind === 'status' ? 'node' : 'edge'}[data-id="${CSS.escape(id)}"]`);

  /** To something that was just added or changed, in whichever view is open. */
  const goTo = (what: NonNullable<Selected>) => {
    setChosen(what);
    if (view === 'list') focusSoon(() => rowOf(what.id));
    else focusSoon(() => drawnAs(what), { preventScroll: true });
  };
  const closePanel = () => {
    ((selected && drawnAs(selected)) ?? canvas())?.focus({ preventScroll: true });
    setChosen(null);
  };
  const openDetails = () => panel.current?.querySelector('input')?.focus();
  /** From one panel to another. What had the focus is gone then. */
  const followTo = (what: Selected) => {
    setChosen(what);
    focusSoon(() => panel.current?.querySelector('h2'));
  };
  /** After removing something: to the canvas, or to the next row. */
  const leave = (id: string, all: string[]) => {
    setChosen(null);
    if (view === 'diagram') return focusSoon(canvas, { preventScroll: true });
    const at = all.indexOf(id);
    const next = all[at + 1] ?? all[at - 1];
    focusSoon(() => (next === undefined ? find('[data-add-move]') : rowOf(next)));
  };

  /** Undoing can take away what has the focus, such as an arrow that was just drawn. */
  const keepFocus = () =>
    focusSoon(
      () =>
        document.activeElement === document.body
          ? (canvas() ?? find('[data-add-move]') ?? find('[aria-label="Undo"]'))
          : (document.activeElement as HTMLElement),
      { preventScroll: true },
    );
  const step = (run: () => void) =>
    change(() => {
      run();
      keepFocus();
    });
  const undo = () => step(edits.undo);
  const redo = () => step(edits.redo);

  // ---- Changes ----

  const setView = (next: View) =>
    setSearch(
      (was) => {
        if (next === usual) was.delete('view');
        else was.set('view', next);
        return was;
      },
      { replace: true },
    );

  // Not through edit: where nobody has placed the statuses yet, they may be arranged again to fit
  // the first moves.
  const pickWorkflow = (workflow: Draft['workflow']) =>
    change(() => {
      edits.edit((now) => chooseWorkflow(now, workflow));
      keepFocus(); // Restrict moves goes away once it is pressed.
    });

  const refuse = (title: string, detail: string) => toast({ problem: true, title, detail });

  const connect = (from: string, to: string) => {
    const why = canConnect(draft, from, to);
    if (why) return refuse('The move wasn’t added', why);
    const move = plainMove(from, to);
    edit(
      (now) => putMove(now, null, move),
      undefined,
      () => goTo({ kind: 'move', id: moveId(move) }),
    );
  };

  const repoint = (id: string, end: 'from' | 'to', to: string) => {
    const old = draft.moves.find((item) => moveId(item) === id);
    if (!old || (end === 'from' ? old.fromStatusId : old.toStatusId) === to) return;
    const next = end === 'from' ? { ...old, fromStatusId: to } : { ...old, toStatusId: to };
    const why = canConnect(removeMove(draft, id), next.fromStatusId, next.toStatusId);
    const taken = draft.moves.some((item) => moveId(item) === moveId(next));
    if (why || taken) {
      return refuse('The move didn’t change', why ?? 'That move is already in the list.');
    }
    edit(
      (now) => putMove(now, id, next),
      undefined,
      () => goTo({ kind: 'move', id: moveId(next) }),
    );
  };

  const dropMove = (id: string) =>
    edit(
      (now) => removeMove(now, id),
      undefined,
      () => leave(id, draft.moves.map(moveId)),
    );

  const dropStatus = (id: string, moveTo?: string) =>
    edit(
      (now) => removeStatus(now, id, moveTo),
      undefined,
      () => {
        setAsked(null);
        leave(
          id,
          draft.statuses.map((item) => item.id),
        );
      },
    );
  /** A status with issues asks where they go. One without simply leaves. */
  const startRemoving = (id: string) => {
    const gone = draft.statuses.find((item) => item.id === id)!;
    const why = whyItStays(draft, gone);
    if (why) return refuse(`${gone.name} wasn’t removed`, why);
    if (asksWhereTo(draft, gone)) return ask({ what: 'remove status', id });
    dropStatus(id);
  };

  const editInDiagram = (id: string) => {
    setView('diagram');
    setChosen({ kind: 'status', id });
    focusSoon(() => {
      const name = panel.current?.querySelector('input');
      // On a phone it is below the drawing, with a note under it that has to show as well.
      name?.scrollIntoView({ block: 'center' });
      return name;
    });
  };

  const discard = () =>
    change(() => {
      edits.reset();
      setAsked(null);
    });

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isBusyWith(event.target)) return;
    const key = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && !event.altKey && (key === 'z' || key === 'y')) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo();
      else undo();
      return;
    }
    if (view !== 'diagram') return;
    if (event.key === 'Escape') {
      if (selected) closePanel();
      else {
        setFullScreen(false);
        keepFocus(); // Save and Undo are in another row then, so they are made anew.
      }
      return;
    }
    // Only what has the focus is removed, or what is selected when the canvas itself has it.
    if (
      (event.key === 'Delete' || event.key === 'Backspace') &&
      selected &&
      (event.target === canvas() || event.target === drawnAs(selected))
    ) {
      event.preventDefault();
      if (selected.kind === 'move') dropMove(selected.id);
      else startRemoving(selected.id);
    }
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const submit = () => {
    // Of two that are alike, the one they named is the one to rename.
    const isRenamed = (id: string) => {
      const name = (all: Draft['statuses']) => all.find((item) => item.id === id)?.name;
      return name(base.statuses) !== name(draft.statuses);
    };
    const wrong = problems.find(({ statusId }) => isRenamed(statusId)) ?? problems[0];
    if (wrong) {
      setStopped(
        wrong.text === 'Enter a name.'
          ? 'A status has no name. Give it one, then save again.'
          : `${wrong.text} Rename one of them, then save again.`,
      );
      editInDiagram(wrong.statusId);
      return;
    }
    setStopped(null);
    setSaving(true);
    save.mutate(bodyOf(draft), {
      onSuccess: () => {
        edits.reset();
        toast({ title: 'Workflow saved', brief: true });
      },
      // What was drawn stays, and Discard then shows the newest version.
      onError: (error) => {
        if (error instanceof ApiError && error.status === 409) onOutdated();
      },
      onSettled: () => setSaving(false),
    });
  };

  const problem = stopped ?? save.error?.message;
  const changes = (
    <Changes
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={undo}
      onRedo={redo}
      changed={changed}
      saving={saving}
      onDiscard={() => ask({ what: 'discard' })}
      onSave={submit}
    />
  );
  const details = {
    draft,
    onEdit: edit,
    onSelect: setChosen,
    onClose: closePanel,
    panel,
  };

  return (
    <div
      ref={page}
      className={clsx(
        'flex flex-col bg-bg-surface',
        filling ? 'fixed inset-0 z-30' : 'min-h-100 flex-1 max-md:min-h-fit',
      )}
    >
      {!filling && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-8 pt-5.5 pb-0.5 max-md:px-4">
          <SettingsSegments />
          {changes}
        </div>
      )}
      <Toolbar
        workflow={draft.workflow}
        onWorkflow={pickWorkflow}
        view={view}
        onView={setView}
        onAddStatus={() => ask({ what: 'add status' })}
        onAddMove={
          open || view === 'list'
            ? undefined
            : () => ask({ what: 'add move', from: status?.id ?? null })
        }
      >
        {filling && changes}
      </Toolbar>

      {view === 'list' ? (
        <div className="flex flex-col gap-3 border-t border-line px-8 pt-5 pb-8 max-md:px-4">
          {problem && <ErrorNote>{problem}</ErrorNote>}
          <div className="pb-3">
            <StatusesList
              statuses={draft.statuses}
              whyItStays={(item) => whyItStays(draft, item)}
              onEdit={editInDiagram}
              onRemove={startRemoving}
            />
          </div>
          {open ? (
            <OpenNote onRestrict={() => pickWorkflow('restricted')} />
          ) : (
            <MovesList
              statuses={draft.statuses}
              moves={draft.moves}
              onAdd={() => ask({ what: 'add move', from: null })}
              onEdit={(id) => ask({ what: 'change move', id })}
              onRemove={dropMove}
            />
          )}
          {warnings.map(({ text }) => (
            <p key={text} className="text-body-sm text-orange-600">
              {text}
            </p>
          ))}
        </div>
      ) : (
        <div
          className={clsx(
            'flex min-h-0 flex-1 border-t border-line max-md:flex-col',
            // On a phone the details go below the drawing, and the page scrolls to them.
            filling ? 'max-md:[&>aside]:max-h-1/2' : 'max-md:min-h-fit',
          )}
        >
          <Suspense fallback={<div className="flex-1 bg-bg-sunken" />}>
            <Canvas
              draft={draft}
              notes={[...problems, ...warnings]}
              selected={selected}
              onSelect={setChosen}
              onEdit={edit}
              onArrange={() =>
                edit((now) => placeStatuses(now, arrange(now.statuses, now.moves, { keep: false })))
              }
              onConnect={connect}
              onConnectNew={(from, at) => ask({ what: 'add status', from, at })}
              onRepoint={repoint}
              onOpenDetails={openDetails}
              fullScreen={fullScreen}
              onFullScreen={() => setFullScreen((was) => !was)}
            >
              {/* Over the drawing, so that it doesn't move when this comes or goes. */}
              {problem && (
                <div className="w-full rounded-6 shadow-raised">
                  <ErrorNote>{problem}</ErrorNote>
                </div>
              )}
              {open && (
                <div className="flex min-h-8 items-center rounded-6 bg-bg-raised pl-3 shadow-raised">
                  <OpenNote onRestrict={() => pickWorkflow('restricted')} />
                </div>
              )}
              <Warnings notes={warnings} onChoose={(id) => setChosen({ kind: 'status', id })} />
            </Canvas>
          </Suspense>
          {selected && status && (
            <StatusPanel
              {...details}
              onSelect={followTo}
              status={status}
              was={base.statuses.find(({ id }) => id === status.id)}
              warnings={warnings
                .filter(({ statusId }) => statusId === status.id)
                .map(({ text }) => text)}
              onAddMove={() => ask({ what: 'add move', from: status.id })}
              onRemove={() => startRemoving(status.id)}
            />
          )}
          {selected && move && (
            <MovePanel {...details} move={move} onRemove={() => dropMove(moveId(move))} />
          )}
        </div>
      )}

      {asking?.what === 'add status' && (
        <AddStatus
          hint="It gets a column on the board when you save."
          taken={draft.statuses.map(({ name }) => name)}
          onClose={() => setAsked(null)}
          onAdd={(name, category) => {
            const id = newId();
            const { from, at } = asking;
            edit(
              (now) => {
                const place = at && from ? beside(now, from, at) : { x: null, y: null };
                const added = addStatus(now, { id, name, category, ...place });
                return from ? putMove(added, null, plainMove(from, id)) : added;
              },
              undefined,
              () => {
                setAsked(null);
                goTo({ kind: 'status', id });
              },
            );
          }}
        />
      )}
      {(asking?.what === 'add move' || asking?.what === 'change move') && (
        <MoveDialog
          statuses={draft.statuses}
          move={
            asking.what === 'change move'
              ? draft.moves.find((item) => moveId(item) === asking.id)!
              : null
          }
          from={asking.what === 'add move' ? asking.from : undefined}
          taken={draft.moves
            .map(moveId)
            .filter((id) => asking.what === 'add move' || id !== asking.id)}
          onClose={() => setAsked(null)}
          onSave={(next) =>
            edit(
              (now) => putMove(now, asking.what === 'change move' ? asking.id : null, next),
              undefined,
              () => {
                setAsked(null);
                goTo({ kind: 'move', id: moveId(next) });
              },
            )
          }
        />
      )}
      {asking?.what === 'remove status' && (
        <RemoveStatus
          status={draft.statuses.find(({ id }) => id === asking.id)!}
          others={draft.statuses.filter(({ id }) => id !== asking.id)}
          onClose={() => setAsked(null)}
          onRemove={(moveTo) => dropStatus(asking.id, moveTo)}
        />
      )}
      {asking?.what === 'discard' && (
        <FormDialog
          open
          title="Discard your changes?"
          submitLabel="Discard changes"
          onClose={() => setAsked(null)}
          onSubmit={discard}
        >
          <p>Everything you changed since the last save will be lost. Undo can’t bring it back.</p>
        </FormDialog>
      )}
      {blocker.state === 'blocked' && (
        <FormDialog
          open
          title="Leave without saving?"
          submitLabel="Leave without saving"
          onClose={() => blocker.reset()}
          onSubmit={() => blocker.proceed()}
        >
          <p>Your changes to the workflow will be lost. Nothing has been saved yet.</p>
        </FormDialog>
      )}
    </div>
  );
}

function OpenNote({ onRestrict }: { onRestrict: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <p className="text-body-sm text-text-subtle">Every move is allowed.</p>
      <Button kind="subtle" onClick={onRestrict} className="text-brand-600!">
        Restrict moves
      </Button>
    </div>
  );
}
