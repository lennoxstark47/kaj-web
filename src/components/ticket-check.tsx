import clsx from 'clsx';
import { Check, X } from 'lucide-react';
import { useId, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { TicketCheck, TicketFinding } from '../api/queries';
import { Button, IconButton } from './button';
import { TypeIcon } from './issue';
import { dashed } from './suggestion';

/*
 * What could be clearer in a new issue. The words come from the server. It never stops anyone: the
 * issue can be created without looking here.
 */

/** Read out when the answer changes. */
export function sayFindings(findings: TicketFinding[]) {
  if (findings.length === 0) return 'Clear enough to start.';
  const things = findings.length === 1 ? 'One thing' : `${findings.length} things`;
  return `${things} could be clearer: ${findings.map((finding) => finding.title).join('. ')}.`;
}

export function TicketCheckPart({
  check,
  onAdd,
  onSplit,
  onShow,
  onDismiss,
  onAgain,
}: {
  check: TicketCheck;
  /** Puts lines at the end of the description, to finish there. */
  onAdd: (finding: TicketFinding, text: string) => void;
  onSplit: (pieces: string[]) => void;
  /** Goes to one of these words in the form. */
  onShow: (words: string[]) => void;
  onDismiss: (kind: TicketFinding['kind']) => void;
  onAgain: () => void;
}) {
  const heading = useId();
  const part = useRef<HTMLDivElement>(null);
  /** The button that was pressed goes away, so the focus moves to what is left of the check. */
  const stay = (work: () => void) => {
    flushSync(work);
    part.current?.focus();
  };
  // Off for the project, or a text that Kaj can't judge. That doesn't mean that it is clear.
  if (!check.checked) return null;
  const { findings } = check;
  return (
    <div
      ref={part}
      role="group"
      tabIndex={-1}
      aria-labelledby={heading}
      className="flex flex-col gap-2 rounded-4"
    >
      <p role="status" className="sr-only">
        {sayFindings(findings)}
      </p>
      {findings.length === 0 ? (
        <div className="flex items-center gap-2">
          <Check size={16} aria-hidden className="shrink-0 text-text-subtle" />
          <h4 id={heading} className="flex-1 text-body-md-strong">
            Clear enough to start
          </h4>
          <Button kind="subtle" onClick={onAgain}>
            Check again
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-body-sm text-text-subtle">
            <h4 id={heading} className="flex-1 text-body-sm-strong">
              Make it clearer
            </h4>
            Optional
          </div>
          <ul aria-labelledby={heading} className="flex flex-col gap-2">
            {findings.map((finding) => (
              <li
                key={finding.kind}
                className={clsx('flex flex-col gap-3 rounded-6 bg-bg-raised p-3', dashed)}
              >
                <div className="flex flex-col gap-1">
                  <p className="text-body-md-strong wrap-anywhere">{finding.title}</p>
                  {finding.detail && <p className="text-text-subtle">{finding.detail}</p>}
                  {finding.pieces.length > 0 && (
                    <ol className="list-inside list-decimal text-text-subtle">
                      {finding.pieces.map((piece) => (
                        <li key={piece} className="wrap-anywhere">
                          {piece}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {finding.add !== null && (
                    <Button kind="secondary" onClick={() => onAdd(finding, finding.add!)}>
                      {finding.add.includes('\n') ? 'Add lines' : 'Add line'}
                    </Button>
                  )}
                  {finding.pieces.length > 0 && (
                    <Button kind="secondary" onClick={() => stay(() => onSplit(finding.pieces))}>
                      Add {finding.pieces.length} subtasks
                    </Button>
                  )}
                  {finding.words.length > 0 && (
                    <Button kind="secondary" onClick={() => onShow(finding.words)}>
                      Show the word
                    </Button>
                  )}
                  <Button
                    kind="subtle"
                    aria-label={`Dismiss: ${finding.title}`}
                    onClick={() => stay(() => onDismiss(finding.kind))}
                  >
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Subtasks that will be created with the issue. */
export function NewSubtasks({
  titles,
  onRemove,
  onEmpty,
}: {
  titles: string[];
  onRemove: (index: number) => void;
  /** The last one was removed, and the focus needs a place. */
  onEmpty: () => void;
}) {
  const heading = useId();
  const list = useRef<HTMLUListElement>(null);
  const remove = (index: number) => {
    flushSync(() => onRemove(index));
    const left = list.current?.querySelectorAll('button') ?? [];
    if (left.length > 0) left[Math.min(index, left.length - 1)]!.focus();
    else onEmpty();
  };
  return (
    <div className="flex flex-col gap-1">
      <p id={heading} className="text-body-sm-strong text-text-subtle">
        Subtasks
      </p>
      <ul
        ref={list}
        aria-labelledby={heading}
        className="divide-y divide-line rounded-6 border border-line"
      >
        {titles.map((title, index) => (
          <li key={title} className="flex items-center gap-2 px-3 py-2">
            <TypeIcon type="subtask" />
            <span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
            <IconButton
              icon={X}
              label={`Remove ${title}`}
              onClick={() => remove(index)}
              className="-my-1.5 -mr-2"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
