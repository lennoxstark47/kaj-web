import clsx from 'clsx';
import { Calendar, ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  useAddress,
  useProjectMembers,
  useUpdateIssue,
  type Suggestions,
  type Issue,
  type IssueChanges,
  type Priority,
  type Project,
} from '../../api/queries';
import { Button } from '../../components/button';
import { issuePath } from '../../components/copy';
import { Avatar, Unassigned } from '../../components/identity';
import {
  Count,
  EpicLabel,
  priorities,
  PriorityIcon,
  StatusLabel,
  statusTone,
  TextLabel,
} from '../../components/issue';
import { SprintChoice } from '../../components/issue-menu';
import { Menu, MenuChoice } from '../../components/menu';
import { madeBy } from '../../components/rule';
import { SuggestedAssignee } from '../../components/suggestion';
import { TimeBar } from '../../components/time-bar';
import { useToast } from '../../components/toast';
import { durationProblem, readDuration, sayHours, writeDuration } from '../../duration';
import { calendarDateWithWeekday, dayOf, timeAgo } from '../../time';
import { splitLabels } from '../create-issue';
import { pointOptions, pointValue, pointsHint } from '../story-points';
import { EntryDialog } from '../time/entry-dialog';
import { Development } from './development';

type Props = {
  issue: Issue;
  project: Project;
  canWrite: boolean;
  suggestions: Suggestions | undefined;
};
const none = 'none';

export function Details({ issue, project, canWrite, suggestions }: Props) {
  const [open, setOpen] = useState(true);
  const { workspace } = useAddress();
  const { data: members = [] } = useProjectMembers();
  const update = useUpdateIssue(issue.key);
  const toast = useToast();
  const save = (changes: IssueChanges) =>
    update.mutate(changes, {
      onError: (error) =>
        toast({ problem: true, title: `${issue.key} didn't change`, detail: error.message }),
    });
  const { assignee, lastChange, parent } = issue;
  const hint = pointsHint(issue.points, issue.type);
  const currentPoints = issue.points?.toString() ?? none;
  const takesEpic = issue.type !== 'epic' && issue.type !== 'subtask';
  const person = (who: { id: string; name: string } | null) => (
    <>
      {who ? <Avatar id={who.id} name={who.name} /> : <Unassigned />}
      <span className="truncate">{who?.name ?? 'Unassigned'}</span>
    </>
  );
  // Someone who left the project can still be the assignee, but can't be chosen again.
  const people = [
    null,
    ...members,
    ...(assignee && !members.some((member) => member.id === assignee.id) ? [assignee] : []),
  ];
  const levels = Object.keys(priorities) as Priority[];
  const level = (priority: Priority) => (
    <>
      <PriorityIcon priority={priority} />
      {priorities[priority]}
    </>
  );
  return (
    <aside aria-label="Details" className="flex w-full shrink-0 flex-col gap-3 lg:w-90">
      <StatusButton
        issue={issue}
        project={project}
        canWrite={canWrite}
        onChange={(statusId) => save({ statusId })}
      />
      <div className="overflow-hidden rounded-8 border border-line">
        <h2 className={clsx('text-body-md-strong', open && 'border-b border-line')}>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex w-full items-center px-4 py-3 text-left hover:bg-bg-hover focus-visible:shadow-[inset_0_0_0_2px_var(--color-brand-600)]"
          >
            <span className="flex-1">Details</span>
            <ChevronDown
              size={16}
              aria-hidden
              className={clsx('text-text-subtle', !open && '-rotate-90')}
            />
          </button>
        </h2>
        {open && (
          <dl className="flex flex-col px-4 py-2">
            <Row label="Assignee">
              <Choice
                label="Assignee"
                canWrite={canWrite}
                value={assignee?.id ?? none}
                options={people.map((who) => ({
                  value: who?.id ?? none,
                  label: who?.name ?? 'Unassigned',
                  show: person(who),
                }))}
                onChange={(id) => save({ assigneeId: id === none ? null : id })}
              >
                {person(assignee)}
              </Choice>
            </Row>
            {canWrite && !assignee && suggestions?.person && (
              <div className="pb-2">
                <dt className="sr-only">Suggested assignee</dt>
                <dd>
                  <SuggestedAssignee
                    person={suggestions.person}
                    little={suggestions.little}
                    onAssign={() => save({ assigneeId: suggestions.person!.id })}
                  />
                </dd>
              </div>
            )}
            <Row label="Reporter">
              <span className="flex min-w-0 items-center gap-2">{person(issue.reporter)}</span>
            </Row>
            <Row label="Priority">
              <Choice
                label="Priority"
                canWrite={canWrite}
                value={issue.priority}
                options={levels.map((value) => ({
                  value,
                  label: priorities[value],
                  show: level(value),
                }))}
                onChange={(priority) => save({ priority })}
              >
                {level(issue.priority)}
              </Choice>
            </Row>
            {takesEpic && (
              <Row label="Epic">
                <Choice
                  label="Epic"
                  canWrite={canWrite}
                  value={parent?.key ?? none}
                  options={[
                    { value: none, label: 'None' },
                    ...project.epics.map(({ key, title }) => ({
                      value: key,
                      label: title,
                      show: <EpicLabel>{title}</EpicLabel>,
                    })),
                  ]}
                  onChange={(key) => save({ parent: key === none ? null : key })}
                >
                  {parent ? <EpicLabel>{parent.title}</EpicLabel> : <None />}
                </Choice>
              </Row>
            )}
            {issue.type === 'subtask' && parent && (
              <Row label="Part of">
                <Link
                  to={issuePath(workspace, parent.key)}
                  title={parent.title}
                  className="truncate rounded-4 text-brand-600 hover:underline"
                >
                  {parent.key} {parent.title}
                </Link>
              </Row>
            )}
            {issue.type !== 'epic' && (
              <Row label="Sprint">
                {canWrite && issue.type !== 'subtask' ? (
                  <Menu
                    label="Sprint"
                    className="max-h-(--radix-dropdown-menu-content-available-height) w-62"
                    trigger={
                      <button type="button" className={valueStyle}>
                        <span className="sr-only">Change sprint: </span>
                        <span className="truncate">{issue.sprint?.name ?? 'Backlog'}</span>
                      </button>
                    }
                  >
                    <SprintChoice
                      project={project.key}
                      value={issue.sprint?.id ?? null}
                      onChange={(sprintId) => save({ sprintId })}
                    />
                  </Menu>
                ) : (
                  <span className="truncate">{issue.sprint?.name ?? 'Backlog'}</span>
                )}
              </Row>
            )}
            <Row label="Story points" hint={hint}>
              <Choice
                label="Story points"
                canWrite={canWrite}
                value={currentPoints}
                options={pointOptions(issue.points)}
                onChange={(value) => {
                  if (value !== currentPoints) save({ points: pointValue(value) });
                }}
              >
                {issue.points === null ? <None /> : <Count>{issue.points}</Count>}
              </Choice>
            </Row>
            <Row label="Estimate">
              <Typed
                label="Estimate"
                canWrite={canWrite}
                value={issue.estimateMinutes === null ? '' : writeDuration(issue.estimateMinutes)}
                placeholder="12h or 1h 30m"
                onSave={(text) => {
                  const estimateMinutes = text.trim() ? readDuration(text) : null;
                  if (estimateMinutes !== undefined && estimateMinutes !== 0) {
                    return save({ estimateMinutes });
                  }
                  toast({
                    problem: true,
                    title: "Estimate didn't change",
                    detail: durationProblem(text),
                  });
                }}
              >
                {issue.estimateMinutes === null ? <None /> : sayHours(issue.estimateMinutes)}
              </Typed>
            </Row>
            <Row label="Due">
              <Typed
                label="Due date"
                canWrite={canWrite}
                value={issue.dueOn ?? ''}
                type="date"
                onSave={(day) => save({ dueOn: day || null })}
              >
                {issue.dueOn ? (
                  <>
                    <Calendar size={16} aria-hidden className="text-text-subtle" />
                    {calendarDateWithWeekday(issue.dueOn)}
                  </>
                ) : (
                  <None />
                )}
              </Typed>
            </Row>
            <Row label="Labels">
              <Typed
                label="Labels"
                canWrite={canWrite}
                value={issue.labels.join(', ')}
                placeholder="Separate with commas"
                onSave={(text) => save({ labels: splitLabels(text) })}
              >
                {issue.labels.length === 0 ? (
                  <None />
                ) : (
                  <span className="flex flex-wrap gap-2 py-2">
                    {issue.labels.map((label) => (
                      <TextLabel key={label}>{label}</TextLabel>
                    ))}
                  </span>
                )}
              </Typed>
            </Row>
          </dl>
        )}
      </div>
      <Development issue={issue} canWrite={canWrite} />
      {issue.time && <TimePanel issue={issue} time={issue.time} project={project} />}
      <p className="text-body-sm text-text-subtle">
        Created {dayOf(issue.createdAt)} by {issue.reporter.name}
      </p>
      <p className="text-body-sm text-text-subtle">
        Updated {timeAgo(lastChange.at).replace(/^[JY]/, (first) => first.toLowerCase())} by{' '}
        {madeBy(lastChange)}
      </p>
    </aside>
  );
}

/** The total, and the people whose time this person may see. */
function TimePanel({
  issue,
  time,
  project,
}: {
  issue: Issue;
  time: NonNullable<Issue['time']>;
  project: Project;
}) {
  const [logging, setLogging] = useState(false);
  const estimate = issue.estimateMinutes;
  const canLog =
    project.permissions.includes('time.log_own') && !issue.archived && !project.archived;
  return (
    <section aria-label="Time" className="overflow-hidden rounded-8 border border-line">
      <div className="flex h-11.5 items-center border-b border-line pr-1 pl-4">
        <h2 className="flex-1 text-body-md-strong">Time</h2>
        {canLog && (
          <Button kind="subtle" onClick={() => setLogging(true)}>
            Log time
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-3 p-4 tabular-nums">
        <p className="flex items-center gap-2">
          <span className="flex-1 text-body-md-strong">{sayHours(time.minutes)} logged</span>
          <span className="text-body-sm text-text-subtle">
            {estimate === null
              ? 'No estimate'
              : time.minutes > estimate
                ? `${sayHours(time.minutes - estimate)} over ${sayHours(estimate)} estimated`
                : `${sayHours(estimate)} estimated`}
          </span>
        </p>
        <TimeBar logged={time.minutes} estimate={estimate} />
        {time.people.length > 0 && (
          <ul className="flex flex-col gap-3">
            {time.people.map((person) => (
              <li key={person.id} className="flex items-center gap-2">
                <Avatar id={person.id} name={person.name} />
                <span className="flex-1 truncate">{person.name}</span>
                <span className="text-body-md-strong">{sayHours(person.minutes)}</span>
              </li>
            ))}
          </ul>
        )}
        {time.onSubtasks > 0 && (
          <p className="text-body-sm text-text-subtle">
            {sayHours(time.onSubtasks)} of this is on subtasks.
          </p>
        )}
        {time.others > 0 && (
          <p className="text-body-sm text-text-subtle">
            {time.people.length > 0
              ? `Who logged the other ${sayHours(time.others)} is private.`
              : 'Who logged it is private.'}
          </p>
        )}
      </div>
      {logging && (
        <EntryDialog
          project={project.key}
          issue={{ key: issue.key, title: issue.title }}
          onClose={() => setLogging(false)}
        />
      )}
    </section>
  );
}

function StatusButton({
  issue,
  project,
  canWrite,
  onChange,
}: Omit<Props, 'suggestions'> & { onChange: (statusId: string) => void }) {
  if (!canWrite) {
    return (
      <div className="flex h-8 items-center">
        <StatusLabel status={issue.status} />
      </div>
    );
  }
  return (
    <div>
      <Menu
        label="Status"
        trigger={
          <button
            type="button"
            className={clsx(
              'flex h-8 max-w-full items-center gap-1.5 rounded-6 px-3 text-body-md-strong',
              statusTone(issue.status).button,
            )}
          >
            <span className="sr-only">Status: </span>
            <span className="truncate">{issue.status.name}</span>
            <ChevronDown size={16} aria-hidden className="shrink-0" />
          </button>
        }
      >
        <MenuChoice
          value={issue.status.id}
          onChange={onChange}
          options={project.statuses.map((status) => {
            // The workflow decides; the status it is already in is simply the one with the tick.
            const move = issue.moves.find((item) => item.statusId === status.id);
            const refused = move !== undefined && !move.allowed;
            const here = status.id === issue.status.id;
            // What the project calls the move, unless there is a reason it can't be made.
            const note = refused ? move.short : here ? null : move?.move;
            return {
              value: status.id,
              label: status.name,
              show: <StatusLabel status={status} />,
              disabled: refused,
              ...(note ? { note } : {}),
            };
          })}
        />
      </Menu>
    </div>
  );
}

const None = () => <span className="text-text-subtlest">None</span>;

function Row({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string | undefined;
}) {
  return (
    <div className="flex min-h-9 items-center gap-2">
      <dt
        className={clsx(
          'w-26 shrink-0 text-body-md-strong text-text-subtle',
          hint && 'mt-1.5 self-start',
        )}
      >
        {label}
      </dt>
      <dd className={clsx('flex min-w-0 flex-1', hint ? 'flex-col items-start' : 'items-center')}>
        {children}
        {hint && <p className="pb-1 text-body-sm text-balance text-text-subtle">{hint}</p>}
      </dd>
    </div>
  );
}

// Reaches past the text on the left, so the text still lines up with rows that can't be changed.
const valueStyle =
  '-ml-2 flex min-h-8 w-[calc(100%+8px)] min-w-0 items-center gap-2 rounded-6 px-2 text-left hover:bg-bg-hover data-[state=open]:bg-bg-hover';

/** A value that opens a menu. Someone who can't change it sees only the value. */
function Choice<T extends string>({
  label,
  canWrite,
  children,
  ...choice
}: { label: string; canWrite: boolean; children: ReactNode } & Parameters<
  typeof MenuChoice<T>
>[0]) {
  if (!canWrite) return <span className="flex min-w-0 items-center gap-2">{children}</span>;
  return (
    <Menu
      label={label}
      className="max-h-(--radix-dropdown-menu-content-available-height) w-62"
      trigger={
        <button type="button" className={valueStyle}>
          <span className="sr-only">Change {label.toLowerCase()}: </span>
          {children}
        </button>
      }
    >
      <MenuChoice {...choice} />
    </Menu>
  );
}

/** A value that turns into a box to type in. Enter or leaving the box saves, Escape cancels. */
function Typed({
  label,
  canWrite,
  value,
  onSave,
  children,
  ...input
}: {
  label: string;
  canWrite: boolean;
  value: string;
  onSave: (value: string) => void;
  children: ReactNode;
  type?: 'date';
  inputMode?: 'numeric';
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (!canWrite) return <span className="flex min-w-0 items-center gap-2">{children}</span>;
  if (draft === null) {
    return (
      <button type="button" className={valueStyle} onClick={() => setDraft(value)}>
        <span className="sr-only">Change {label.toLowerCase()}: </span>
        {children}
      </button>
    );
  }
  const finish = () => {
    if (draft !== value) onSave(draft);
    setDraft(null);
  };
  return (
    <input
      {...input}
      autoFocus
      aria-label={label}
      autoComplete="off"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Enter') finish();
        if (event.key === 'Escape') setDraft(null);
      }}
      className="-ml-2 h-8 w-[calc(100%+8px)] min-w-0 rounded-6 border border-brand-600 bg-bg-surface px-[7px] shadow-[inset_0_0_0_1px_var(--color-brand-600)] focus-visible:shadow-[inset_0_0_0_1px_var(--color-brand-600)]"
    />
  );
}
