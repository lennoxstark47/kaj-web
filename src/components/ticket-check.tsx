import clsx from 'clsx';
import { Check, X } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { TicketCheck, TicketFinding, WrittenForMe } from '../api/queries';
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
  return `${things} could be clearer: ${findings.map(({ title }) => (title.endsWith('?') ? title : `${title}.`)).join(' ')}`;
}

/** What AI was asked to write about the text as it is now. */
export type Asked = { draft: WrittenForMe | undefined; error: string | undefined; busy: boolean };
export type AskAi = {
  end: Asked;
  pieces: Asked;
  onAsk: (want: 'end' | 'pieces') => void;
};

/** A draft isn't real yet, so it says where it is from and waits for a button. */
function FromAi({
  asked,
  nothing,
  children,
}: {
  asked: Asked;
  nothing: string;
  children: ReactNode;
}) {
  const { draft, error } = asked;
  const empty = draft && !draft.line && draft.pieces.length === 0;
  return (
    <div role="status" className="flex flex-col gap-1 empty:hidden">
      {error && <p className="text-body-sm-strong text-red-600">{error}</p>}
      {draft && !empty && (
        <>
          <p className="text-body-sm text-text-subtle">
            From AI. You can change it after adding it.
          </p>
          {children}
        </>
      )}
      {empty && !draft.question && <p className="text-text-subtle">{nothing}</p>}
      {empty && draft.question && (
        <>
          <p className="wrap-anywhere">AI asks: {draft.question}</p>
          <p className="text-body-sm text-text-subtle">
            Write the answer in the description, then try again.
          </p>
        </>
      )}
    </div>
  );
}

const Pieces = ({ pieces }: { pieces: string[] }) => (
  <ol className="list-inside list-decimal text-text-subtle">
    {pieces.map((piece) => (
      <li key={piece} className="wrap-anywhere">
        {piece}
      </li>
    ))}
  </ol>
);

const card = clsx('flex flex-col gap-3 rounded-6 bg-bg-raised p-3', dashed);

/** For an issue that Kaj can't read by itself. Nothing is sent until the button is pressed. */
export function OtherLanguage({
  again,
  busy,
  error,
  onCheck,
}: {
  /** It was checked, and changed since. */
  again: boolean;
  busy: boolean;
  error: string | undefined;
  onCheck: () => void;
}) {
  return (
    <div className={card}>
      <div className="flex flex-col gap-1">
        <p className="text-body-md-strong">
          {again ? 'The issue changed since the check' : 'Kaj only reads English by itself'}
        </p>
        <p className="text-text-subtle">
          {again
            ? 'Only what is new is sent to AI.'
            : 'AI can translate this issue for the check. Your text stays as it is.'}
        </p>
        {error && (
          <p role="alert" className="text-body-sm-strong text-red-600">
            {error}
          </p>
        )}
      </div>
      <div>
        <Button kind="secondary" busy={busy} onClick={onCheck}>
          {again ? 'Check again with AI' : 'Check it with AI'}
        </Button>
      </div>
    </div>
  );
}

export function TicketCheckPart({
  check,
  ai,
  onAdd,
  onSplit,
  onShow,
  onDismiss,
  onAgain,
}: {
  check: TicketCheck;
  /** Empty when AI is off, or isn't for this person. */
  ai: AskAi | null;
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
  const long = ai !== null && check.longParagraph;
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
      {findings.length === 0 && !long ? (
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
              <li key={finding.kind} className={card}>
                <div className="flex flex-col gap-1">
                  <p className="text-body-md-strong wrap-anywhere">{finding.title}</p>
                  {finding.detail && <p className="text-text-subtle">{finding.detail}</p>}
                  {finding.pieces.length > 0 && <Pieces pieces={finding.pieces} />}
                </div>
                {ai && finding.kind === 'end' && (
                  <FromAi asked={ai.end} nothing="">
                    <p className="wrap-anywhere">{ai.end.draft?.line}</p>
                  </FromAi>
                )}
                <div className="flex flex-wrap gap-2">
                  {finding.add !== null && (
                    <Button kind="secondary" onClick={() => onAdd(finding, finding.add!)}>
                      {finding.add.includes('\n') ? 'Add lines' : 'Add line'}
                    </Button>
                  )}
                  {ai && finding.kind === 'end' && finding.add !== null && (
                    <Button
                      kind="secondary"
                      busy={ai.end.busy}
                      // The same button, so the keyboard keeps its place when the draft arrives.
                      onClick={() =>
                        ai.end.draft?.line ? onAdd(finding, ai.end.draft.line) : ai.onAsk('end')
                      }
                    >
                      {ai.end.draft?.line ? 'Use it' : 'Write it for me'}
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
            {long && (
              <li className={card}>
                <div className="flex flex-col gap-1">
                  <p className="text-body-md-strong">This is a long paragraph</p>
                  <p className="text-text-subtle">AI can look for separate pieces of work in it.</p>
                </div>
                <FromAi asked={ai.pieces} nothing="AI found only one piece of work.">
                  <Pieces pieces={ai.pieces.draft?.pieces ?? []} />
                </FromAi>
                <div className="flex flex-wrap gap-2">
                  {ai.pieces.draft?.pieces.length ? (
                    <Button
                      key="split"
                      kind="secondary"
                      onClick={() => stay(() => onSplit(ai.pieces.draft!.pieces))}
                    >
                      Add {ai.pieces.draft.pieces.length} subtasks
                    </Button>
                  ) : (
                    <Button
                      key="split"
                      kind="secondary"
                      busy={ai.pieces.busy}
                      onClick={() => ai.onAsk('pieces')}
                    >
                      Split it for me
                    </Button>
                  )}
                  <Button
                    kind="subtle"
                    aria-label="Dismiss: This is a long paragraph"
                    onClick={() => stay(() => onDismiss('pieces'))}
                  >
                    Dismiss
                  </Button>
                </div>
              </li>
            )}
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
