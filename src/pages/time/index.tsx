import { ChevronLeft, ChevronRight, Lock, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import {
  useAddress,
  useChangeSheet,
  useCsvAddress,
  useTimeWeek,
  type Project,
  type SheetChange,
  type TimeEntry,
  type TimeWeek,
} from '../../api/queries';
import { Button, ButtonLink, IconButton } from '../../components/button';
import { LoadProblem } from '../../components/notes';
import { RoleNeeded } from '../../components/role-needed';
import { Segments } from '../../components/segments';
import { Select } from '../../components/select';
import { useToast } from '../../components/toast';
import { sayHours } from '../../duration';
import { calendarDateWithWeekday, calendarDayFrom, calendarDayOf } from '../../time';
import { useTitle } from '../../use-title';
import { useCurrentProject } from '../project';
import { EntryDialog } from './entry-dialog';
import { IssueName, LatestEntries, PersonName, WeekStatusLabel, WeekTable } from './tables';
import { byIssue, longDay, mondayOf, ownLast, sum, totalOf, weekName } from './week';

/** The week is in the address, so it can be shared and the browser's Back button works. */
export function useWeekInAddress() {
  const [params, setParams] = useSearchParams();
  const given = params.get('week') ?? '';
  const week = /^\d{4}-\d\d-\d\d$/.test(given) && !isNaN(Date.parse(given)) ? given : undefined;
  const setWeek = (next: string | undefined) =>
    setParams((current) => {
      const changed = new URLSearchParams(current);
      if (next) changed.set('week', next);
      else changed.delete('week');
      return changed;
    });
  return { week: week && mondayOf(week), setWeek };
}

export function WeekSwitch({
  week,
  today,
  onChange,
  thisWeek = false,
}: {
  week: string;
  today: string;
  onChange: (week: string | undefined) => void;
  thisWeek?: boolean;
}) {
  const now = mondayOf(today);
  return (
    <>
      <IconButton
        icon={ChevronLeft}
        label="Week before"
        onClick={() => onChange(calendarDayFrom(-7, week))}
      />
      <h2 aria-live="polite" className="text-body-md-strong">
        {weekName(week, today)}
      </h2>
      <IconButton
        icon={ChevronRight}
        label="Week after"
        disabled={week >= now}
        className="disabled:text-line-strong"
        onClick={() => onChange(calendarDayFrom(7, week))}
      />
      {thisWeek && (
        <Button kind="subtle" onClick={() => onChange(undefined)}>
          This week
        </Button>
      )}
    </>
  );
}

export function TimeSegments({ data }: { data: TimeWeek | undefined }) {
  const { workspace } = useAddress();
  const project = useCurrentProject();
  if (!project.time.approval || !project.permissions.includes('timesheet.decide')) return null;
  const base = `/w/${workspace}/${project.key}/time`;
  const waiting = data?.waiting.reduce((total, { count }) => total + count, 0) ?? 0;
  return (
    <Segments
      label="Time"
      options={[
        { to: base, label: 'Timesheets' },
        { to: `${base}/approvals`, label: 'Approvals', count: waiting },
      ]}
    />
  );
}

/** Asks for a change to a week, and says what happened. */
export function useSheetAction() {
  const change = useChangeSheet();
  const toast = useToast();
  return {
    busy: change.isPending,
    run: (what: SheetChange, title: string) =>
      change.mutate(what, {
        onSuccess: () => toast({ title }),
        onError: (error) =>
          toast({ problem: true, title: "The week didn't change", detail: error.message }),
      }),
  };
}

export function TimePage() {
  const project = useCurrentProject();
  useTitle('Time', project.name);
  const canLog = project.permissions.includes('time.log_own');
  const { week, setWeek } = useWeekInAddress();
  const query = useTimeWeek(week, canLog);
  if (!canLog) return <RoleNeeded role="developer" page="Time" />;
  if (query.error && !query.data) {
    return <LoadProblem error={query.error} retry={() => void query.refetch()} />;
  }
  if (!query.data) return null;
  return <Week project={project} data={query.data} setWeek={setWeek} />;
}

type Dialog = { entry?: TimeEntry } | null;
const everyone = 'everyone';

function Week({
  project,
  data,
  setWeek,
}: {
  project: Project;
  data: TimeWeek;
  setWeek: (week: string | undefined) => void;
}) {
  const team = data.sees !== 'own';
  const [who, setWho] = useState(everyone);
  const [group, setGroup] = useState<'person' | 'issue'>('person');
  const [dialog, setDialog] = useState<Dialog>(null);
  const csv = useCsvAddress();
  const sheet = useSheetAction();
  const own = data.people.find((row) => row.own);
  // A manager's own row comes last, because this is about the team. Anyone else starts with their own.
  const rows = data.sees === 'all' ? ownLast(data.people) : data.people;
  const chosen = team && rows.some((row) => row.person.id === who) ? who : everyone;
  const people = rows.filter((row) => chosen === everyone || row.person.id === chosen);
  const entries = data.entries.filter(({ person }) => chosen === everyone || person.id === chosen);
  const days = totalOf(people);
  const status = own?.sheet?.status;
  const locked = status === 'submitted' || status === 'approved';
  const canLog = !project.archived && !locked;
  const name = weekName(data.week, data.today);
  const issues = byIssue(people);
  return (
    <div className="flex flex-col gap-5 px-8 pt-4 pb-8">
      <TimeSegments data={data} />
      <div className="flex flex-wrap items-center gap-2">
        <WeekSwitch week={data.week} today={data.today} onChange={setWeek} thisWeek />
        <div className="ml-auto flex flex-wrap gap-2">
          {team && (
            <>
              <Select
                look="compact"
                aria-label="Person"
                value={chosen}
                onChange={setWho}
                options={[
                  { value: everyone, label: 'Everyone' },
                  ...rows.map(({ person }) => ({ value: person.id, label: person.name })),
                ]}
              />
              <Select
                look="compact"
                aria-label="Group by"
                value={group}
                onChange={setGroup}
                options={[
                  { value: 'person', label: 'By person' },
                  { value: 'issue', label: 'By issue' },
                ]}
              />
            </>
          )}
          {data.sees === 'all' && (
            <ButtonLink
              download
              href={csv('time.csv', {
                from: data.week,
                to: calendarDayFrom(6, data.week),
                person: chosen === everyone ? undefined : chosen,
              })}
            >
              Export CSV
            </ButtonLink>
          )}
          {canLog && status && (
            <Button
              kind="secondary"
              busy={sheet.busy}
              onClick={() =>
                sheet.run({ what: 'submit', week: data.week }, `${name} submitted for approval`)
              }
            >
              {own?.sheet?.decidedBy ? 'Submit again' : 'Submit week'}
            </Button>
          )}
          {canLog && (
            <Button icon={Plus} onClick={() => setDialog({})}>
              Log time
            </Button>
          )}
        </div>
      </div>
      <OwnWeeks data={data} setWeek={setWeek} />
      {team && group === 'person' ? (
        <WeekTable
          week={{ ...data, days }}
          first="Person"
          empty="Nobody has logged time this week."
          total={{ days, minutes: sum(days) }}
          rows={people.map((row) => ({
            id: row.person.id,
            name: <PersonName person={row.person} own={row.own && data.sees === 'shared'} />,
            days: row.days,
            minutes: row.minutes,
            inside: row.issues.map((issue) => ({
              id: issue.key,
              name: <IssueName issue={issue} />,
              days: issue.days,
              minutes: issue.minutes,
            })),
          }))}
        />
      ) : (
        <WeekTable
          week={{ ...data, days }}
          first="Issue"
          empty={team ? 'Nobody has logged time this week.' : 'You haven’t logged time this week.'}
          total={{ days, minutes: sum(days) }}
          rows={issues.map((issue) => ({
            id: issue.key,
            name: <IssueName issue={issue} />,
            days: issue.days,
            minutes: issue.minutes,
          }))}
        />
      )}
      {data.sees === 'own' && (
        <LockLine>
          Only you, your project managers and workspace admins can see your entries.
        </LockLine>
      )}
      {data.sees === 'shared' && data.sharedFrom && (
        <LockLine>
          Everyone who can log time in this project can see time logged since{' '}
          {longDay(calendarDayOf(data.sharedFrom))}. Earlier entries stay private.
        </LockLine>
      )}
      <LatestEntries
        key={data.week}
        title={team ? 'Latest entries' : 'My latest entries'}
        entries={entries}
        today={data.today}
        onOpen={(entry) => setDialog({ entry })}
      />
      {dialog && (
        <EntryDialog
          project={project.key}
          today={data.today}
          {...dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

export const LockLine = ({ children }: { children: ReactNode }) => (
  <p className="flex items-center gap-2 text-body-sm text-text-subtle">
    <Lock size={16} aria-hidden className="shrink-0" />
    {children}
  </p>
);

type OwnWeek = TimeWeek['ownWeeks'][number];

/** Your week on the screen, and any other week of yours that waits for you or for an answer. */
function OwnWeeks({
  data,
  setWeek,
}: {
  data: TimeWeek;
  setWeek: (week: string | undefined) => void;
}) {
  const sheet = useSheetAction();
  const own = data.people.find((row) => row.own);
  const here = own?.sheet;
  const managers = data.approvers.filter((person) => person.manager);
  const names = managers.slice(0, 2).map((person) => person.name);
  const who = names.length > 0 ? names.join(' or ') : 'a workspace admin';
  const others = data.ownWeeks.filter(({ week }) => week !== data.week).slice(0, 3);
  const line = ({ week, status, minutes, ...rest }: OwnWeek, elsewhere: boolean) => {
    const name = weekName(week, data.today);
    return (
      <section
        key={week}
        aria-label={`Your week ${name}`}
        className="flex min-h-11 flex-wrap items-center gap-3 rounded-6 bg-bg-sunken py-1.5 pr-1 pl-4"
      >
        {(elsewhere || status === 'submitted') && (
          <>
            <span className="text-body-md-strong">{name}</span>
            <span className="tabular-nums">{sayHours(minutes)}</span>
          </>
        )}
        <WeekStatusLabel status={status} reopened={rest.decidedBy !== null} />
        <span className="min-w-0 flex-1 wrap-anywhere text-text-subtle">
          {status === 'submitted' ? `Waiting for ${who} to approve` : whatWasDecided(status, rest)}
        </span>
        {status === 'submitted' ? (
          <Button
            kind="subtle"
            busy={sheet.busy}
            onClick={() => sheet.run({ what: 'withdraw', week }, `${name} is open again`)}
          >
            Withdraw
          </Button>
        ) : (
          elsewhere && (
            <Button kind="subtle" onClick={() => setWeek(week)}>
              Open week
            </Button>
          )
        )}
      </section>
    );
  };
  return (
    <>
      {here &&
        (here.status === 'submitted' || here.decidedBy) &&
        line({ ...here, week: data.week, minutes: own.minutes }, false)}
      {others.map((week) => line(week, true))}
    </>
  );
}

function whatWasDecided(
  status: OwnWeek['status'],
  { decidedBy, decidedAt, reason }: Pick<OwnWeek, 'decidedBy' | 'decidedAt' | 'reason'>,
) {
  if (status === 'approved') {
    const when = decidedAt ? ` on ${calendarDateWithWeekday(calendarDayOf(decidedAt))}` : '';
    return `By ${decidedBy!.name}${when}. To change something, ask a project manager to reopen the week.`;
  }
  return `${decidedBy!.name}: “${reason}”`;
}
