import { Lightbulb, X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  useAddress,
  useCatchUp,
  useCatchUpDiscussion,
  type CatchUp,
  type CatchUpDiscussion,
} from '../../api/queries';
import { Button, IconButton } from '../../components/button';
import { agoInText, useMinute } from '../../components/claude-note';
import { issuePath } from '../../components/copy';
import { ErrorNote } from '../../components/notes';
import { shortAgoInText } from '../../components/pull-request';
import { madeBy } from '../../components/rule';
import { dashed } from '../../components/suggestion';
import { timeWithClock } from '../../time';
import { describeChange, nameOf } from './change';

/*
 * "Where this stands", screen 49. What code found is there at once, and what AI read in the comments
 * follows. Every line leads to where it comes from. Nothing here changes the issue.
 */

type Statement = CatchUpDiscussion['decided'][number];
type Source = Statement['sources'][number];
type OnShow = (kind: 'comments' | 'history', id: string) => void;

/** "yesterday 16:20", in the middle of a sentence. */
export const whenInText = (iso: string, now?: Date) =>
  timeWithClock(iso, now)
    .replace(/^(Just now|Yesterday)/, (word) => word.toLowerCase())
    .replace(/, (?=\d\d:\d\d$)/, ' ');

/** "Nadia Rahman’s comment", or "Claude’s comment for Priya Sen". */
export const whoseComment = ({ by, throughClaude }: Extract<Source, { kind: 'comment' }>) =>
  throughClaude ? `Claude’s comment for ${by.name}` : `${by.name}’s comment`;

/** What a screen reader hears when the answer is there. */
export function sayCatchUp(
  known: CatchUp | undefined,
  discussion: CatchUpDiscussion | undefined,
  busy: boolean,
) {
  if (!known) return '';
  const count = (number: number, what: string) =>
    number === 0 ? `Nothing ${what}` : `${number} ${what}`;
  return [
    ...(busy ? ['AI is reading the comments'] : []),
    ...(discussion && !busy
      ? [count(discussion.decided.length, 'decided'), count(discussion.open.length, 'still open')]
      : []),
    known.finishedAt
      ? 'Finished'
      : known.waitingFor.length === 0
        ? 'Waiting for nothing that Kaj can see'
        : `Waiting for ${known.waitingFor.length === 1 ? 'one thing' : `${known.waitingFor.length} things`}`,
  ]
    .map((sentence) => `${sentence}.`)
    .join(' ');
}

const linkStyle = 'rounded-4 text-left text-body-sm text-brand-600 wrap-anywhere hover:underline';

function SourceLink({ source, onShow }: { source: Source; onShow: OnShow }) {
  const { workspace } = useAddress();
  if (source.kind === 'pull') {
    return (
      <a href={source.url} target="_blank" rel="noreferrer" className={linkStyle}>
        Pull request, updated {shortAgoInText(source.updatedAt)}
        <span className="sr-only"> (opens GitHub)</span>
      </a>
    );
  }
  if (source.kind === 'issue') {
    return (
      <Link to={issuePath(workspace, source.key)} className={linkStyle}>
        {source.key} {source.title}
      </Link>
    );
  }
  const who =
    source.kind === 'comment'
      ? whoseComment(source)
      : source.throughGithub
        ? 'GitHub'
        : madeBy(source);
  return (
    <button
      type="button"
      className={linkStyle}
      onClick={() => onShow(source.kind === 'comment' ? 'comments' : 'history', source.id)}
    >
      {who.charAt(0).toUpperCase() + who.slice(1)}, {whenInText(source.at)}
    </button>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
      <dt className="shrink-0 text-body-md-strong sm:w-22">{name}</dt>
      <dd className="flex min-w-0 flex-1 flex-col gap-3">{children}</dd>
    </div>
  );
}

function Statements({
  given,
  nothing,
  onShow,
}: {
  given: Statement[];
  nothing: string;
  onShow: OnShow;
}) {
  if (given.length === 0) return <p className="text-text-subtle">{nothing}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {given.map(({ text, sources }) => (
        <li key={text}>
          <p className="wrap-anywhere">{text}</p>
          <ul aria-label="Where it comes from" className="flex flex-col items-start">
            {sources.map((source) => (
              <li
                key={
                  source.kind === 'pull'
                    ? source.url
                    : source.kind === 'issue'
                      ? source.key
                      : source.id
                }
              >
                <SourceLink source={source} onShow={onShow} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function LatestChanges({ changes, onShow }: { changes: CatchUp['changes']; onShow: OnShow }) {
  return (
    <ul className="flex flex-col gap-3">
      {changes.map((change) => {
        const { title, body } = describeChange(change);
        return (
          <li key={change.id} className="flex flex-col items-start">
            <div className="flex flex-wrap items-center gap-x-2 wrap-anywhere">
              <span>
                {change.rule ? `${madeBy(change).replace(/^a rule/, 'A rule')},` : nameOf(change)}{' '}
                {title}
              </span>
              {/* The text of a description isn't sent here. The history has it. */}
              {change.field !== 'description' && body}
            </div>
            <button
              type="button"
              className={linkStyle}
              onClick={() => onShow('history', change.id)}
            >
              <span className="sr-only">Show in history: </span>
              <span className="inline-block first-letter:uppercase">{whenInText(change.at)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function CatchUpPanel({
  issueKey,
  onClose,
  onShow,
}: {
  issueKey: string;
  onClose: () => void;
  onShow: OnShow;
}) {
  useMinute();
  const heading = useId();
  const { data: known, error } = useCatchUp(issueKey);
  const ai = known?.discussion.ai;
  const discussion = useCatchUpDiscussion(issueKey, ai === 'ready');
  const read = discussion.data;
  // Also while it is read again, when the old answer is still there.
  const busy = discussion.isFetching;
  const withAi = Boolean(read) || busy || Boolean(discussion.error);
  return (
    <section
      aria-labelledby={heading}
      className={`flex flex-col gap-4 rounded-8 bg-bg-raised p-4 ${dashed}`}
    >
      <div className="flex items-center gap-2">
        <Lightbulb size={16} aria-hidden className="shrink-0 text-text-subtle" />
        <h3 id={heading} className="flex-1 text-title-sm">
          Where this stands
        </h3>
        {known && (
          <span className="text-body-sm text-text-subtle">{withAi ? 'From AI' : 'Without AI'}</span>
        )}
        <IconButton icon={X} label="Close" onClick={onClose} className="-my-1.5 -mr-2" />
      </div>
      <p role="status" className="sr-only">
        {sayCatchUp(known, read, busy)}
      </p>
      {error && !known && <ErrorNote>{error.message}</ErrorNote>}
      {known && (
        <dl className="flex flex-col gap-4">
          {read ? (
            <>
              <Row name="Decided">
                <Statements
                  given={read.decided}
                  nothing="AI found nothing that was decided."
                  onShow={onShow}
                />
              </Row>
              <Row name="Still open">
                <Statements
                  given={read.open}
                  nothing="AI found nothing that is still open."
                  onShow={onShow}
                />
              </Row>
            </>
          ) : (
            withAi && (
              <Row name="Comments">
                {busy ? (
                  <p className="text-text-subtle">AI is reading them…</p>
                ) : (
                  <NotRead message={discussion.error?.message} again={discussion.refetch} />
                )}
              </Row>
            )
          )}
          <Row name="Waiting for">
            <Statements
              given={known.waitingFor}
              nothing={
                known.finishedAt
                  ? `Nothing. It was finished ${whenInText(known.finishedAt)}.`
                  : 'Nothing that Kaj can see.'
              }
              onShow={onShow}
            />
          </Row>
          {known.changes.length > 0 && (
            <Row name="Changes">
              <LatestChanges changes={known.changes} onShow={onShow} />
            </Row>
          )}
        </dl>
      )}
      {read ? (
        <Written
          read={read}
          changed={known?.discussion.version !== read.version}
          mayAsk={ai === 'ready'}
          busy={busy}
          error={discussion.error?.message}
          again={discussion.refetch}
        />
      ) : (
        ai === 'few' && (
          <p className="text-body-sm text-text-subtle">
            With only a few comments, nothing is sent to AI.
          </p>
        )
      )}
    </section>
  );
}

function NotRead({ message, again }: { message: string | undefined; again: () => unknown }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <ErrorNote>{message}</ErrorNote>
      <Button kind="secondary" onClick={() => void again()}>
        Try again
      </Button>
    </div>
  );
}

/** How old the answer is, and whether it still holds. Only the button asks again. */
function Written({
  read,
  changed,
  mayAsk,
  busy,
  error,
  again,
}: {
  read: CatchUpDiscussion;
  changed: boolean;
  mayAsk: boolean;
  busy: boolean;
  error: string | undefined;
  again: () => unknown;
}) {
  const ago = agoInText(read.writtenAt);
  const since = changed
    ? 'The comments changed since.'
    : ago === 'just now'
      ? 'It isn’t written again until something changes.'
      : 'Nothing changed since.';
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-body-sm text-text-subtle">
        Written {ago}. {since}
        {read.read < read.total && ` AI read the newest ${read.read} of ${read.total} comments.`}
      </p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {changed && mayAsk && (
        <Button kind="secondary" busy={busy} onClick={() => void again()}>
          Read them again
        </Button>
      )}
    </div>
  );
}
