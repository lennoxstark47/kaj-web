import { Check } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { DraftChoices, DraftedProject } from '../../api/queries';
import { Button } from '../../components/button';
import { Checkbox, controlStyle } from '../../components/field';
import { dashed } from '../../components/suggestion';
import { calendarDate } from '../../time';
import { Sources } from './ticket';
import {
  against,
  choose,
  inOneLine,
  reasons,
  sayAside,
  whereFrom,
  workflowNames,
  type LeftOut,
  type Question,
  type Ticket,
} from './words';

/* Beside the drafted issues: what Kaj asks, the workflow, and what was left out. */

type Props = {
  draft: DraftedProject;
  choices: DraftChoices;
  onChange: (next: DraftChoices) => void;
};

export function Beside({ draft, choices, onChange }: Props) {
  const { questions, workflow, leftOut, setAside, documents, tickets, deadline, sprints } = draft;
  const open = questions.filter(
    ({ id }) => !choices.dismissed.includes(id) && !choices.answers[id],
  ).length;
  // What nothing was made of can be a long list, and is rarely needed.
  const isRest = ({ why }: LeftOut) => why === 'no_work' || why === 'not_sure';
  const first = leftOut.filter((one) => !isRest(one));
  const rest = leftOut.filter(isRest);
  const maker = draft.byAi ? 'AI' : 'Kaj';
  const [all, setAll] = useState(false);
  const [showAside, setShowAside] = useState(false);
  const others = setAside.reduce((sum, { sentences }) => sum + sentences, 0);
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
              tickets={tickets.filter(({ id }) => question.tickets.includes(id))}
              unticked={choices.unticked}
              documents={documents}
              answer={choices.answers[question.id] ?? ''}
              dismissed={choices.dismissed.includes(question.id)}
              onAnswer={(answer) => onChange(choose.answer(choices, question, tickets, answer))}
              onDismiss={() => onChange(choose.dismiss(choices, question, tickets))}
              onTick={(id) => onChange(choose.tick(choices, id))}
            />
          ))}
        </section>
      )}
      {/* When the sprints end too late, that is a question. */}
      {deadline && !questions.some(({ kind }) => kind === 'late') && (
        <section className="flex flex-col gap-2">
          <h2 className="text-title-sm">Deadline</h2>
          <p>
            To be ready by {calendarDate(deadline.day)}
            <span className="block text-body-sm text-text-subtle" title={deadline.source.text}>
              {inOneLine(whereFrom(deadline.source, documents))}
            </span>
          </p>
          {sprints.length > 0 && (
            <p className="text-body-sm text-text-subtle">
              It becomes the goal of the last sprint, which ends on{' '}
              {calendarDate(sprints.at(-1)!.endsOn)}.
            </p>
          )}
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
      {(leftOut.length > 0 || others > 0) && (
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
                  ? `One sentence that ${maker} made no issue of`
                  : `${rest.length} sentences that ${maker} made no issue of`}
              </button>
              {all && <ul className="flex flex-col gap-3">{rest.map(add)}</ul>}
            </>
          )}
          {others > 0 && (
            <>
              <button
                type="button"
                aria-expanded={showAside}
                onClick={() => setShowAside(!showAside)}
                className="self-start rounded-4 text-left text-brand-600 hover:underline"
              >
                {others === 1
                  ? 'One other sentence, and where it is'
                  : `${others} other sentences, and where they are`}
              </button>
              {showAside && (
                <>
                  <p className="text-body-sm text-text-subtle">
                    Kaj saw nothing in them that asks for work. If you miss something, look there.
                  </p>
                  <ul aria-label="Where they are" className="flex flex-col gap-1">
                    {setAside.map((one) => (
                      <li
                        key={`${one.document} ${one.under}`}
                        className="text-body-sm wrap-anywhere"
                      >
                        {sayAside(one, draft)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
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

/** The issues that were made of what the documents say. After an answer, not all of them hold. */
function Affected({
  tickets,
  unticked,
  contradicted,
  onTick,
}: {
  tickets: Ticket[];
  unticked: string[];
  contradicted: string[];
  onTick: (id: string) => void;
}) {
  const title = useId();
  return (
    <div role="group" aria-labelledby={title} className="flex flex-col gap-1.5">
      <p id={title} className="text-body-sm-strong text-text-subtle">
        Issues about this. Untick what no longer holds
      </p>
      {tickets.map(({ id, title }) => (
        <label key={id} className="flex gap-2">
          <span className="flex h-5 items-center">
            <Checkbox checked={!unticked.includes(id)} onChange={() => onTick(id)} />
          </span>
          <span className="min-w-0 wrap-anywhere">
            {title}
            {contradicted.includes(id) && (
              <span className="block text-body-sm text-text-subtle">
                Your answer says otherwise
              </span>
            )}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Where an answer will stand. */
const goesTo = ({ tickets }: Question) =>
  tickets.length === 0
    ? 'It becomes the goal of the last sprint.'
    : tickets.length === 1
      ? 'It is written into the issue.'
      : 'It is written into the issues about it.';

function Asked({
  question,
  tickets,
  unticked,
  documents,
  answer,
  dismissed,
  onAnswer,
  onDismiss,
  onTick,
}: {
  question: Question;
  /** Those that the question is about. */
  tickets: Ticket[];
  unticked: string[];
  documents: DraftedProject['documents'];
  answer: string;
  dismissed: boolean;
  onAnswer: (answer: string) => void;
  onDismiss: () => void;
  onTick: (id: string) => void;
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
          {answer !== '' && !writing && tickets.length > 1 && (
            <Affected
              tickets={tickets}
              unticked={unticked}
              contradicted={against(question, tickets, answer)}
              onTick={onTick}
            />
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
