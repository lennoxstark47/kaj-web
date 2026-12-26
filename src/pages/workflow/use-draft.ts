import { useMemo, useState } from 'react';
import type { WorkflowSettings } from '../../api/queries';
import {
  change,
  draftOf,
  redo,
  sameAs,
  startHistory,
  undo,
  type Draft,
  type History,
} from './draft';
import { keepPlaces } from './places';

/** What is being edited, and what it was when editing began. */
type Kept = { base: Draft; history: History };

/**
 * What to show: the unsaved changes, or else what the server has. New answers from the server never
 * replace changes. They do replace a history in which everything was undone.
 */
export function current(kept: Kept | null, server: Draft): Kept {
  if (kept && (isChanged(kept) || kept.base.settingsVersion === server.settingsVersion)) {
    return kept;
  }
  return { base: server, history: startHistory(server) };
}

/** Places that were only worked out are not a change by themselves. */
export const isChanged = ({ base, history: { now } }: Kept): boolean =>
  now !== base && !sameAs(now, base) && !sameAs(now, keepPlaces(base, base));

/** "after" is for what follows from the change, such as selecting what was added. */
export type Edit = (next: (draft: Draft) => Draft, group?: string, after?: () => void) => void;

export function useDraft(settings: WorkflowSettings) {
  const [kept, setKept] = useState<Kept | null>(null);
  const server = useMemo(() => draftOf(settings), [settings]);
  const shown = useMemo(() => current(kept, server), [kept, server]);
  const changed = useMemo(() => isChanged(shown), [shown]);

  const step = (take: (history: History) => History) =>
    setKept((was) => {
      const at = current(was, server);
      return { ...at, history: take(at.history) };
    });
  return {
    draft: shown.history.now,
    /** As it was before the unsaved changes. */
    base: shown.base,
    changed,
    canUndo: shown.history.past.length > 0,
    canRedo: shown.history.future.length > 0,
    edit: (next: (draft: Draft) => Draft, group?: string) =>
      step((history) => {
        const draft = next(history.now);
        return draft === history.now ? history : change(history, draft, group);
      }),
    undo: () => step(undo),
    redo: () => step(redo),
    reset: () => setKept(null),
  };
}
