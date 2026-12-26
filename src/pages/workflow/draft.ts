import type { Move, StatusCategory, WorkflowSettings } from '../../api/queries';
import { whyLastStays } from '../../components/status-dialogs';

/* The workflow while it is being edited. Nothing is written until Save changes. */

export type DraftStatus = {
  id: string;
  isNew: boolean;
  name: string;
  category: StatusCategory;
  issues: number;
  /** Rules that are on and use it. A new one has none. */
  rules?: string[];
  x: number | null;
  y: number | null;
};
export type DraftMove = Move;
export type Draft = {
  settingsVersion: number;
  workflow: 'open' | 'restricted';
  statuses: DraftStatus[];
  moves: DraftMove[];
  /** "issues" is how many it had, to know whether there are any to ask about. */
  removed: { id: string; moveTo: string; issues: number }[];
};

/** A move's own name, used where one has to be told from another. */
export const moveId = (m: Pick<Move, 'fromStatusId' | 'toStatusId'>) =>
  `${m.fromStatusId ?? 'any'}>${m.toStatusId}`;

/** A move in words: "To do to In progress". */
export function sayMove(
  move: Pick<Move, 'fromStatusId' | 'toStatusId'>,
  statuses: { id: string; name: string }[],
) {
  const name = (id: string | null) =>
    id === null ? 'Any status' : (statuses.find((status) => status.id === id)?.name ?? '');
  return `${name(move.fromStatusId)} to ${name(move.toStatusId)}`;
}

/**
 * An id for a status that isn't saved yet. crypto.randomUUID only exists on https, and Kaj may run
 * on plain http inside a company, so this makes the same kind of id by hand.
 */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40; // Version 4
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // The usual variant
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

export function draftOf(settings: WorkflowSettings): Draft {
  return {
    settingsVersion: settings.settingsVersion,
    workflow: settings.workflow,
    statuses: settings.statuses.map((status) => ({ ...status, isNew: false })),
    moves: settings.moves,
    removed: [],
  };
}

/** What is sent to save it. */
export function bodyOf(draft: Draft) {
  return {
    settingsVersion: draft.settingsVersion,
    workflow: draft.workflow,
    moves: draft.moves.map((move) => ({ ...move, name: move.name?.trim() || null })),
    statuses: draft.statuses.map(({ id, isNew, name, category, x, y }) => {
      const placed = x !== null && y !== null;
      return {
        id,
        isNew,
        name: name.trim(),
        category,
        x: placed ? Math.round(x) : null,
        y: placed ? Math.round(y) : null,
      };
    }),
    removed: draft.removed.map(({ id, moveTo }) => ({ id, moveTo })),
  };
}

/** Whether saving would change nothing. The order of moves and statuses means nothing here. */
export function sameAs(draft: Draft, original: Draft): boolean {
  const said = (one: Draft) => {
    const { workflow, moves, statuses, removed } = bodyOf(one);
    return JSON.stringify([
      workflow,
      moves
        .map((move) => [
          moveId(move),
          move.name,
          move.who,
          [...move.requiredFields].sort(),
          move.subtasksDone,
        ])
        .sort(byFirst),
      statuses.map(({ id, name, category, x, y }) => [id, name, category, x, y]).sort(byFirst),
      removed.map(({ id, moveTo }) => [id, moveTo]).sort(byFirst),
    ]);
  };
  return said(draft) === said(original);
}
const byFirst = (a: unknown[], b: unknown[]) => (String(a[0]) < String(b[0]) ? -1 : 1);

const inOrder: StatusCategory[] = ['todo', 'active', 'done'];

/**
 * The new status goes where its column will be on the board: after the last status of its category,
 * else after the last of an earlier one, else first.
 */
export function addStatus(
  draft: Draft,
  status: Pick<DraftStatus, 'id' | 'name' | 'category' | 'x' | 'y'>,
): Draft {
  const rank = inOrder.indexOf(status.category);
  const same = draft.statuses.findLastIndex((item) => item.category === status.category);
  const earlier = draft.statuses.findLastIndex((item) => inOrder.indexOf(item.category) < rank);
  const at = (same >= 0 ? same : earlier) + 1;
  return {
    ...draft,
    statuses: draft.statuses.toSpliced(at, 0, { ...status, isNew: true, issues: 0 }),
  };
}

const changeStatus = (draft: Draft, id: string, next: Partial<DraftStatus>): Draft => ({
  ...draft,
  statuses: draft.statuses.map((status) => (status.id === id ? { ...status, ...next } : status)),
});
export const renameStatus = (draft: Draft, id: string, name: string) =>
  changeStatus(draft, id, { name });
export const setCategory = (draft: Draft, id: string, category: StatusCategory) =>
  changeStatus(draft, id, { category });

/** Puts many statuses in their places at once, so arranging them is one change. */
export function placeStatuses(
  draft: Draft,
  places: ReadonlyMap<string, { x: number; y: number }>,
): Draft {
  return {
    ...draft,
    statuses: draft.statuses.map((status) => {
      const place = places.get(status.id);
      return place ? { ...status, x: place.x, y: place.y } : status;
    }),
  };
}

export const whyItStays = (draft: Draft, status: DraftStatus): string | null =>
  whyLastStays(
    status.category,
    draft.statuses.filter((item) => item.id !== status.id),
  );

/** Whether to ask first: issues need a new place, its own or those of a status removed before it, or a rule uses it. */
export const asksWhereTo = (draft: Draft, status: DraftStatus): boolean =>
  status.issues > 0 ||
  (status.rules?.length ?? 0) > 0 ||
  draft.removed.some((gone) => gone.moveTo === status.id && gone.issues > 0);

/**
 * Takes a status out with every move that touches it. Issues that were to land in it go to moveTo
 * instead. Leave moveTo out when nothing has to move: the server still wants an answer, so it gets
 * a status of the same category, or else the first.
 */
export function removeStatus(draft: Draft, id: string, moveTo?: string): Draft {
  const status = draft.statuses.find((item) => item.id === id);
  const statuses = draft.statuses.filter((item) => item.id !== id);
  const target =
    statuses.find((item) => item.id === moveTo) ??
    statuses.find((item) => item.category === status?.category) ??
    statuses[0];
  if (!status || !target) return draft;
  const removed = draft.removed.map((gone) =>
    gone.moveTo === id ? { ...gone, moveTo: target.id } : gone,
  );
  return {
    ...draft,
    statuses,
    moves: draft.moves.filter((move) => move.fromStatusId !== id && move.toStatusId !== id),
    // The server has never heard of a new status, so there is nothing to tell it.
    removed: status.isNew
      ? removed
      : [...removed, { id, moveTo: target.id, issues: status.issues }],
  };
}

/** Adds a move, or changes the one that was called wasId. A pair never has two. */
export function putMove(draft: Draft, wasId: string | null, move: DraftMove): Draft {
  const id = moveId(move);
  const others = draft.moves.filter((item) => moveId(item) === wasId || moveId(item) !== id);
  const at = others.findIndex((item) => moveId(item) === wasId);
  return { ...draft, moves: at < 0 ? [...others, move] : others.with(at, move) };
}
export const removeMove = (draft: Draft, id: string): Draft => ({
  ...draft,
  moves: draft.moves.filter((move) => moveId(move) !== id),
});

/**
 * The simple straight line a project starts from: each status leads to the next, in board order.
 * It is only a suggestion, and the person changes it before saving.
 */
export function straightLine(statuses: { id: string }[]): DraftMove[] {
  return statuses.slice(0, -1).map((status, place) => ({
    name: null,
    fromStatusId: status.id,
    toStatusId: statuses[place + 1]!.id,
    who: 'anyone',
    requiredFields: [],
    subtasksDone: false,
  }));
}

export function chooseWorkflow(draft: Draft, workflow: Draft['workflow']): Draft {
  if (workflow === draft.workflow) return draft;
  // Turning it on with nothing in it would refuse every move, so start from a straight line.
  const moves =
    workflow === 'restricted' && draft.moves.length === 0
      ? straightLine(draft.statuses)
      : draft.moves;
  return { ...draft, workflow, moves };
}

/** Something to say about one status. */
export type StatusNote = { statusId: string; text: string };

/**
 * The warnings given before saving. None stops a save: a project may want a status that only the
 * settings can reach. New issues start in a To do status, so nothing has to lead to one.
 */
export function warningsFor(draft: Draft): StatusNote[] {
  if (draft.workflow === 'open') return [];
  const into = new Set<string>();
  const outOf = new Set<string>();
  for (const move of draft.moves) {
    into.add(move.toStatusId);
    if (move.fromStatusId === null) {
      for (const { id } of draft.statuses) if (id !== move.toStatusId) outOf.add(id);
    } else {
      outOf.add(move.fromStatusId);
    }
  }
  return draft.statuses.flatMap(({ id, name: written, category }) => {
    const name = written.trim() || 'a status without a name';
    return [
      ...(category !== 'todo' && !into.has(id)
        ? [{ statusId: id, text: `Nothing leads to ${name}.` }]
        : []),
      ...(category !== 'done' && !outOf.has(id)
        ? [{ statusId: id, text: `Nothing leads out of ${name}.` }]
        : []),
    ];
  });
}

/** Names that would stop a save. Claude finds a status by its name, so no two may be alike. */
export function problemsFor(draft: Draft): StatusNote[] {
  const plain = (name: string) => name.trim().toLowerCase();
  return draft.statuses.flatMap(({ id, name }) => {
    if (plain(name) === '') return [{ statusId: id, text: 'Enter a name.' }];
    const twice = draft.statuses.some(
      (other) => other.id !== id && plain(other.name) === plain(name),
    );
    return twice ? [{ statusId: id, text: `Two statuses are called ${name.trim()}.` }] : [];
  });
}

/** Why there can't be a move between these two, or null when there can. */
export function whyNoMove(from: string | null, to: string, taken: string[]): string | null {
  if (from === to) return 'A move can’t lead to the status it starts from.';
  if (taken.includes(moveId({ fromStatusId: from, toStatusId: to }))) {
    return 'That move is already in the list.';
  }
  return null;
}
/** Why an arrow can't be drawn between these two, or null when it can. */
export function canConnect(draft: Draft, from: string | null, to: string): string | null {
  if (draft.workflow === 'open') {
    return 'Every move is allowed in an open workflow. Restrict it to choose the moves.';
  }
  // Start and the "Any status" labels are on the canvas too, but no arrow can end there.
  const isStatus = (id: string) => draft.statuses.some((status) => status.id === id);
  if (!isStatus(to) || (from !== null && !isStatus(from))) {
    return 'A move leads from one status to another.';
  }
  return whyNoMove(from, to, draft.moves.map(moveId));
}

/** Every step can be taken back. "group" is what the last step was about, while it can still grow. */
export type History = { past: Draft[]; now: Draft; future: Draft[]; group?: string | undefined };

const mostSteps = 100;

export const startHistory = (draft: Draft): History => ({ past: [], now: draft, future: [] });

/**
 * Changes in a row with the same group are one step, such as typing a name or one drag. Give each
 * drag its own group, or two drags of one status become a single step.
 */
export function change(history: History, draft: Draft, group?: string): History {
  if (JSON.stringify(draft) === JSON.stringify(history.now)) return history;
  if (group !== undefined && group === history.group) return { ...history, now: draft };
  return {
    past: [...history.past, history.now].slice(-mostSteps),
    now: draft,
    future: [],
    group,
  };
}

export function undo(history: History): History {
  const now = history.past.at(-1);
  if (!now) return history;
  return { past: history.past.slice(0, -1), now, future: [history.now, ...history.future] };
}

export function redo(history: History): History {
  const [now, ...future] = history.future;
  if (!now) return history;
  return { past: [...history.past, history.now], now, future };
}
