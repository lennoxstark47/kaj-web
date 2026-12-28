import { Check } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { DraftChoices, DraftedProject } from '../../api/queries';
import { Button } from '../../components/button';
import { Checkbox, controlStyle } from '../../components/field';
import { dashed } from '../../components/suggestion';
import { Sources } from './ticket';
import {
  choose,
  inOneLine,
  reasons,
  whereFrom,
  workflowNames,
  type LeftOut,
  type Question,
} from './words';

/* Beside the drafted issues: what Kaj asks, the workflow, and what was left out. */

type Props = {
  draft: DraftedProject;
  choices: DraftChoices;
  onChange: (next: DraftChoices) => void;
};

export function Beside({ draft, choices, onChange }: Props) {
  const { questions, workflow, leftOut, documents } = draft;
  const open = questions.filter(
    ({ id }) => !choices.dismissed.includes(id) && !choices.answers[id],
  ).length;
  // What AI made nothing of can be a long list, and is rarely needed.
  const first = leftOut.filter(({ why }) => why !== 'no_work');
  const rest = leftOut.filter(({ why }) => why === 'no_work');
  const [all, setAll] = useState(false);
  const add = (one: LeftOut) => (
    <Outside
      key={one.id}
      one={one}
      documents={documents}
      added={choices.added.includes(one.id)}
      onAdd={() => onChange(choose.add(choices, one.id))}
    />
  );
  return (
    <aside aria-label="Before you create it" className="flex shrink-0 flex-col gap-6 xl:w-90">
      {(questions.length > 0 || (draft.byAi && !draft.compared)) && (
        <section className="flex flex-col gap-2">
          <h2 className="text-title-sm">
            {open === 0
              ? 'No open questions'
              : `${open} ${open === 1 ? 'question' : 'questions'} for you`}
          </h2>
          {draft.byAi && !draft.compared && (
            <p className="text-text-subtle">
              AI couldn’t look for statements that contradict each other.
            </p>
          )}
          {questions.map((question) => (
            <Asked
              key={question.id}
              question={question}
              documents={documents}
              answer={choices.answers[question.id] ?? ''}
              dismissed={choices.dismissed.includes(question.id)}
              onAnswer={(answer) => onChange(choose.answer(choices, question.id, answer))}
              onDismiss={() => onChange(choose.dismiss(choices, question.id))}
            />
          ))}
        </section>
      )}
      {workflow.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-title-sm">Workflow</h2>
          {workflow.map(({ id, source }) => (
            <label key={id} className="flex gap-2">
              <span className="flex h-5 items-center">
                <Checkbox
                  checked={!choices.unticked.includes(id)}
                  onChange={() => onChange(choose.tick(choices, id))}
                />
              </span>
              <span className="min-w-0">
                {workflowNames[id]}
                <span className="block text-body-sm text-text-subtle" title={source.text}>
                  {inOneLine(whereFrom(source, documents))}
                </span>
              </span>
            </label>
          ))}
        </section>
      )}
      {leftOut.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-title-sm">Left out</h2>
          {first.length > 0 && <ul className="flex flex-col gap-3">{first.map(add)}</ul>}
          {rest.length > 0 && (
            <>
              <button
                type="button"
                aria-expanded={all}
                onClick={() => setAll(!all)}
                className="self-start rounded-4 text-left text-brand-600 hover:underline"
              >
                {rest.length === 1
                  ? 'One sentence that AI made no issue of'
                  : `${rest.length} sentences that AI made no issue of`}
              </button>
              {all && <ul className="flex flex-col gap-3">{rest.map(add)}</ul>}
            </>
          )}
        </section>
      )}
      <p className="text-body-sm text-text-subtle">
        Nobody is assigned, and no sprint is started. Invite people once the project exists.
      </p>
    </aside>
  );
}

function Outside({
  one,
  documents,
  added,
  onAdd,
}: {
  one: LeftOut;
  documents: DraftedProject['documents'];
  added: boolean;
  onAdd: () => void;
}) {
  return (
    <li className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <p className="wrap-anywhere">{one.title}</p>
        <p className="text-body-sm text-text-subtle" title={one.sources[0]!.text}>
          {reasons[one.why]}. {inOneLine(whereFrom(one.sources[0]!, documents))}
        </p>
      </div>
      <Button
        kind="subtle"
        aria-pressed={added}
        aria-label={`${added ? 'Added' : 'Add it'}: ${one.title}`}
        onClick={onAdd}
        {...(added ? { icon: Check } : {})}
      >
        {added ? 'Added' : 'Add it'}
      </Button>
    </li>
  );
}

/** Where an answer will stand. */
const goesTo = ({ tickets }: Question) =>
  tickets.length === 0
    ? 'It becomes the goal of the last sprint.'
    : tickets.length === 1
      ? 'It is written into the issue.'
      : `It is written into the ${tickets.length} issues.`;

function Asked({
  question,
  documents,
  answer,
  dismissed,
  onAnswer,
  onDismiss,
}: {
  question: Question;
  documents: DraftedProject['documents'];
  answer: string;
  dismissed: boolean;
  onAnswer: (answer: string) => void;
  onDismiss: () => void;
}) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState(answer);
  const field = useId();
  const first = useRef<HTMLButtonElement>(null);
  const done = (next: string) => {
    onAnswer(next.trim());
    setWriting(false);
    // The field is gone, so the focus goes back to the button that opened it.
    requestAnimationFrame(() => first.current?.focus());
  };
  return (
    <article
      aria-label={question.question}
      className={`flex flex-col gap-2 rounded-8 bg-bg-raised p-3 ${dashed}`}
    >
      <h3 className="text-body-md-strong wrap-anywhere">{question.question}</h3>
      {!dismissed && (
        <>
          <p className="text-text-subtle">{question.detail}</p>
          {question.sources.length > 0 && (
            <Sources sources={question.sources} documents={documents} />
          )}
          {answer !== '' && !writing && (
            <p className="wrap-anywhere">
              <span className="text-body-md-strong">Your answer:</span> {answer}
            </p>
          )}
        </>
      )}
      {writing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() !== '') done(text);
          }}
        >
          <label htmlFor={field} className="text-body-sm-strong text-text-subtle">
            Your answer
          </label>
          <textarea
            id={field}
            rows={2}
            maxLength={1000}
            value={text}
            autoFocus
            aria-describedby={`${field}-note`}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && done(answer)}
            className={`${controlStyle} h-auto py-2`}
          />
          <p id={`${field}-note`} className="text-body-sm text-text-subtle">
            {goesTo(question)}
          </p>
          <div className="flex gap-2">
            <Button type="submit" kind="secondary" disabled={text.trim() === ''}>
              Save answer
            </Button>
            <Button kind="subtle" onClick={() => done(answer)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          {!dismissed && (
            <Button
              ref={first}
              kind="secondary"
              onClick={() => {
                setText(answer);
                setWriting(true);
              }}
            >
              {answer === '' ? 'Answer' : 'Change'}
            </Button>
          )}
          <Button kind="subtle" onClick={onDismiss}>
            {dismissed ? 'Ask again' : 'Dismiss'}
          </Button>
        </div>
      )}
    </article>
  );
}
