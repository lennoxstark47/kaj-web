import clsx from 'clsx';
import { ArrowRight, Check, Lightbulb } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useAddress, type IssueType, type SuggestedPerson, type Suggestions } from '../api/queries';
import { sayTime } from '../duration';
import { Button } from './button';
import { issuePath } from './copy';
import { Avatar } from './identity';
import { TypeIcon } from './issue';

/*
 * How a suggestion looks, wherever it is. A dashed edge means that it isn't real yet, and nothing is
 * ever filled in without a button. The words about a person come from the server.
 */

export const dashed = 'border border-dashed border-line-strong';

export const pointsOpen = (points: number) => `${points} ${points === 1 ? 'point' : 'points'} open`;

/** "MED-12", "MED-12 and MED-21", "MED-12, MED-21 and MED-27". */
export const listKeys = (keys: string[]) =>
  keys.length < 2 ? keys.join('') : `${keys.slice(0, -1).join(', ')} and ${keys.at(-1)}`;

/** Which issues the points come from. */
export function sayPointsFrom(from: string[], person: SuggestedPerson | null) {
  const above =
    person !== null &&
    from.length > 1 &&
    from.length === person.issues.length &&
    from.every((key) => person.issues.includes(key));
  return above ? `As on the ${from.length} issues above` : `As on ${listKeys(from)}`;
}

/** A button that has done its work keeps its place and the focus, and says so. */
function TakeButton({
  taken,
  onTake,
  words: [take, done],
  about,
  kind,
}: {
  taken: boolean;
  onTake: () => void;
  words: [take: string, done: string];
  /** For screen readers, such as the person's name. */
  about: string;
  kind: 'secondary' | 'subtle';
}) {
  return (
    <Button
      kind={kind}
      {...(taken ? { icon: Check, 'aria-disabled': true } : { onClick: onTake })}
      aria-label={`${taken ? done : take} ${about}`}
      className={clsx(taken && 'cursor-default')}
    >
      {taken ? done : take}
    </Button>
  );
}

/** Opens beside the form, so that nothing typed is lost. */
function IssueLine({
  issue,
  details,
}: {
  issue: { key: string; type: IssueType; title: string };
  details: string[];
}) {
  const { workspace } = useAddress();
  return (
    <li className="flex gap-2">
      <span className="flex h-5 items-center">
        <TypeIcon type={issue.type} named />
      </span>
      <div className="min-w-0 flex-1">
        <Link
          to={issuePath(workspace, issue.key)}
          target="_blank"
          title={issue.title}
          className="block truncate rounded-4 hover:underline"
        >
          {issue.title}
          <span className="sr-only"> (opens in a new tab)</span>
        </Link>
        <p className="text-body-sm text-text-subtle">{[issue.key, ...details].join(' · ')}</p>
      </div>
    </li>
  );
}

type Taking = {
  /** Who and how many points are in the form now. */
  assignee: string | null;
  points: number | null | undefined;
  onAssign: (id: string) => void;
  onPoints: (points: number) => void;
};

/** Beside the form for a new issue: who could take it, what is like it, and points. */
export function SuggestionsPanel({
  project,
  data,
  waiting,
  check,
  brief = false,
  ...taking
}: Taking & {
  project: string;
  /** Empty until there is an answer. */
  data: Suggestions | undefined;
  /** What to say until then. */
  waiting: string;
  /** What could be clearer in the issue comes first. */
  check?: ReactNode;
  /** While something could be clearer, only who could take it, in a line. */
  brief?: boolean;
}) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-4">
      <h3 id={heading} className="flex items-center gap-2 text-title-sm">
        <Lightbulb size={16} aria-hidden className="text-text-subtle" />
        Suggestions
      </h3>
      <p role="status" className="sr-only">
        {data && announce(data)}
      </p>
      {check}
      {data ? (
        <Answer project={project} data={data} brief={brief} {...taking} />
      ) : (
        <p className="text-body-sm text-text-subtle">{waiting}</p>
      )}
    </section>
  );
}

/** Short, because it is read out while someone types. */
function announce({ person, open }: Suggestions) {
  const same = open.length > 0 ? ` ${open.length} open and much the same.` : '';
  return `${person ? `Suggested: ${person.name}.` : 'Nobody suggested.'}${same}`;
}

/** Why it says little, or nothing. */
function howMuch({ finished, alike, little }: Suggestions, project: string) {
  if (finished === 0) return `Nothing is finished in ${project} yet. Suggestions come from that.`;
  if (alike.length === 0) return 'No finished issue is like this one.';
  return little
    ? `${project} has ${finished} finished ${finished === 1 ? 'issue' : 'issues'}. Suggestions get better as more are finished.`
    : null;
}

function Answer({
  project,
  data,
  assignee,
  points,
  onAssign,
  onPoints,
  brief,
}: Taking & { project: string; data: Suggestions; brief: boolean }) {
  const { person, others, alike, open } = data;
  const reason = howMuch(data, project);
  const showTries = ({ tries, minutes }: Suggestions['alike'][number]) => [
    tries,
    ...(minutes === null ? [] : [sayTime(minutes)]),
  ];
  const possible = (who: SuggestedPerson) => (
    <li key={who.id} className="flex gap-2">
      <Avatar id={who.id} name={who.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-md-strong">{who.name}</p>
        <p className="text-body-sm text-text-subtle">
          {who.short}. {pointsOpen(who.openPoints)}
        </p>
      </div>
      <TakeButton
        kind="subtle"
        taken={assignee === who.id}
        onTake={() => onAssign(who.id)}
        words={['Assign', 'Assigned']}
        about={who.name}
      />
    </li>
  );
  const copies = open.length > 0 && (
    <Part title="Already open, and much the same">
      {open.map((issue) => (
        <IssueLine
          key={issue.key}
          issue={issue}
          details={[
            issue.status.name,
            issue.assignee ? `${issue.assignee.name} has it` : 'nobody has it',
          ]}
        />
      ))}
    </Part>
  );
  if (brief) {
    return (
      <>
        {person && <Part title="Who could take it">{possible(person)}</Part>}
        {copies}
      </>
    );
  }
  return (
    <>
      {reason && (
        <div>
          {alike.length > 0 && <p className="text-body-md-strong">Little to go on</p>}
          <p className="text-body-sm text-text-subtle">{reason}</p>
        </div>
      )}
      {person ? (
        <div
          className={clsx(
            'flex flex-col gap-3 rounded-8 bg-bg-raised p-3',
            assignee === person.id ? 'border border-line' : dashed,
          )}
        >
          <div className="flex items-center gap-2">
            <Avatar id={person.id} name={person.name} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-body-md-strong">{person.name}</p>
              <p className="text-body-sm text-text-subtle">{pointsOpen(person.openPoints)}</p>
            </div>
            <TakeButton
              kind="secondary"
              taken={assignee === person.id}
              onTake={() => onAssign(person.id)}
              words={['Assign', 'Assigned']}
              about={person.name}
            />
          </div>
          <p>{person.reason}</p>
          <ul
            aria-label={`Finished by ${person.name}`}
            className="flex flex-col gap-2 border-t border-line pt-3"
          >
            {alike
              .filter((issue) => person.issues.includes(issue.key))
              .map((issue) => (
                <IssueLine key={issue.key} issue={issue} details={showTries(issue)} />
              ))}
          </ul>
        </div>
      ) : (
        alike.length > 0 && (
          <Part title="Finished, by someone who can't take it now">
            {alike.map((issue) => (
              <IssueLine key={issue.key} issue={issue} details={showTries(issue)} />
            ))}
          </Part>
        )
      )}
      {others.length > 0 && <Part title="Also possible">{others.map(possible)}</Part>}
      {copies}
      {data.points && (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-body-md-strong">
              {data.points.points} {data.points.points === 1 ? 'point' : 'points'}
            </p>
            <p className="text-body-sm text-text-subtle">
              {sayPointsFrom(data.points.from, person)}
            </p>
          </div>
          <TakeButton
            kind="subtle"
            taken={points === data.points.points}
            onTake={() => onPoints(data.points!.points)}
            words={['Use', 'Used']}
            about={`${data.points.points} points`}
          />
        </div>
      )}
      <WithoutAi />
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <h4 id={id} className="text-body-sm-strong text-text-subtle">
        {title}
      </h4>
      <ul aria-labelledby={id} className="flex flex-col gap-3">
        {children}
      </ul>
    </div>
  );
}

/** Where it comes from. */
export function WithoutAi({ icon = false }: { icon?: boolean }) {
  return (
    <p className="flex items-center gap-2 text-body-sm text-text-subtlest">
      {icon && <Lightbulb size={16} aria-hidden className="shrink-0 text-text-subtle" />}
      Worked out from this project's finished issues, without AI.
    </p>
  );
}

/** Under the empty assignee of an issue. */
export function SuggestedAssignee({
  person,
  little,
  onAssign,
}: {
  person: SuggestedPerson;
  little: boolean;
  onAssign: () => void;
}) {
  return (
    <div className={clsx('flex items-start gap-2 rounded-6 p-2', dashed)}>
      <Avatar id={person.id} name={person.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-md-strong">{person.name}</p>
        <p className="text-body-sm text-text-subtle">
          Suggested{little && ', with little to go on'}: {person.short}
        </p>
      </div>
      <Button kind="secondary" aria-label={`Assign ${person.name}`} onClick={onAssign}>
        Assign
      </Button>
    </div>
  );
}

/** What went wrong in issues like it, in the words of the people who were there. */
export function BeforeYouStart({ data }: { data: Suggestions }) {
  const { workspace } = useAddress();
  const { alike, mistakes } = data;
  const fixed = alike.filter((issue) => issue.fixed > 0).length;
  const intro =
    alike.length === 1
      ? 'The only finished issue like this one had to be fixed.'
      : `${fixed} of ${alike.length} finished issues like this one had to be fixed.`;
  return (
    <section
      aria-label="Before you start"
      className={clsx('flex max-w-170 flex-col gap-3 rounded-8 p-4', dashed)}
    >
      <div className="flex items-center gap-2">
        <Lightbulb size={16} aria-hidden className="text-text-subtle" />
        <h2 className="flex-1 text-title-sm">Before you start</h2>
        <span className="text-body-sm text-text-subtle">From past issues</span>
      </div>
      <p>
        {intro} Look out for the same {mistakes.length === 1 ? 'thing' : 'things'}:
      </p>
      <ul className="flex flex-col gap-3">
        {mistakes.map(({ issue, text, from }) => (
          <li key={`${issue.key} ${text}`} className="flex gap-2">
            <span className="flex h-5 items-center text-text-subtle">
              <ArrowRight size={16} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="wrap-anywhere">“{text}”</p>
              <p className="flex text-body-sm text-text-subtle">
                <Link
                  to={issuePath(workspace, issue.key)}
                  title={issue.title}
                  className="truncate rounded-4 hover:underline"
                >
                  {issue.key} {issue.title}
                </Link>
                <span className="shrink-0 whitespace-pre">
                  {' · '}from a {from === 'comment' ? 'comment' : 'commit message'}
                </span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
