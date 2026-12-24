import { useSyncExternalStore } from 'react';
import type { ClaudeNote } from '../api/queries';
import { timeAgo } from '../time';

// One clock for every card, so hundreds of them don't each keep a timer.
const listeners = new Set<() => void>();
let minute = 0;
let timer: ReturnType<typeof setInterval> | undefined;
function everyMinute(listener: () => void) {
  listeners.add(listener);
  timer ??= setInterval(() => {
    minute += 1;
    for (const tell of listeners) tell();
  }, 60_000);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearInterval(timer);
    timer = undefined;
  };
}
/** Draws the component again every minute, for times such as "4 min ago". */
export const useMinute = () => useSyncExternalStore(everyMinute, () => minute);

const verbs = { created: 'Created', moved: 'Moved', updated: 'Updated', restored: 'Restored' };

/** "4 min ago", in the middle of a sentence. */
export const agoInText = (iso: string) =>
  timeAgo(iso).replace(/^(Just now|Yesterday)$/, (word) => word.toLowerCase());

/** "Moved by Claude 4 min ago". */
export function ClaudeNoteText({ note }: { note: ClaudeNote }) {
  useMinute();
  return (
    <span className="truncate" title={`Claude for ${note.by}`}>
      {verbs[note.action]} by Claude {agoInText(note.at)}
    </span>
  );
}
